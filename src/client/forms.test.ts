import assert from 'node:assert/strict'
import { test } from 'node:test'
import { FormCancelReason } from '../protocol/codecs/modal_form_response.ts'
import { joined } from '../../test/support/fake.ts'

test('forms waits for action, message, and custom modal forms and sends responses/cancellations', async () => {
  const { connection, client } = joined('1.26.70')
  assert.equal(client.forms.current, undefined)

  const actionP = client.forms.nextActionForm()
  connection.receive('modal_form_request', { form_id: 1, data: JSON.stringify({ type: 'form', title: 'Menu', content: 'Pick', buttons: [{ text: 'First' }] }) })
  const action = await actionP
  const open = () => client.forms.current
  assert.equal(open()?.id, 1)
  action.select(0)
  assert.equal(open(), undefined)

  const msgP = client.forms.nextMessageForm()
  connection.receive('modal_form_request', { form_id: 2, data: JSON.stringify({ type: 'modal', title: 'Confirm', content: 'Ok?', button1: 'Yes', button2: 'No' }) })
  const msg = await msgP
  msg.choose(1)
  msg.choose(2)

  const modalP = client.forms.nextModalForm()
  connection.receive('modal_form_request', { form_id: 3, data: JSON.stringify({ type: 'custom_form', title: 'Opts', content: [{ type: 'toggle', text: 'A' }] }) })
  const modal = await modalP
  modal.submit([true])
  modal.cancel(FormCancelReason.Busy)
  modal.cancel()

  const answers = connection.sent.flatMap(p => p.name === 'modal_form_response' ? [p.params] : [])
  assert.deepEqual(answers.map(a => [a.form_id, a.data, a.cancel_reason]), [
    [1, '0\n', undefined],
    [2, 'true\n', undefined],
    [2, 'false\n', undefined],
    [3, '[true]\n', undefined],
    [3, undefined, 'busy'],
    [3, undefined, 'closed']
  ])

  // mismatched form kind throws clear errors
  const wrongAction = client.forms.nextActionForm()
  connection.receive('modal_form_request', { form_id: 4, data: JSON.stringify({ type: 'modal', title: 'M', content: '', button1: '1', button2: '2' }) })
  await assert.rejects(wrongAction, /Expected an action form, got modal/)
  open()?.cancel()

  const wrongMsg = client.forms.nextMessageForm()
  connection.receive('modal_form_request', { form_id: 5, data: JSON.stringify({ type: 'form', title: 'F', content: '', buttons: [] }) })
  await assert.rejects(wrongMsg, /Expected a message form, got form/)
  open()?.cancel()

  const wrongModal = client.forms.nextModalForm()
  connection.receive('modal_form_request', { form_id: 6, data: JSON.stringify({ type: 'form', title: 'F', content: '', buttons: [] }) })
  await assert.rejects(wrongModal, /Expected a custom modal form, got form/)
})

test('a form that comes while another is open is refused, and one that the server closes is answered', async () => {
  const { connection, client } = joined('1.26.70'), slider = { type: 'slider', text: 'S', min: 0, max: 9 }
  const receive = (id: number) => { connection.receive('modal_form_request', { form_id: id, data: JSON.stringify({ type: 'custom_form', title: 'T', content: [slider, slider, { type: 'toggle', text: 'A' }] }) }); client.step() }
  const answers = () => connection.sent.flatMap(p => p.name === 'modal_form_response' ? [[p.params.form_id, p.params.data ?? p.params.cancel_reason]] : [])
  receive(1)
  receive(2)
  assert.equal(client.forms.current?.id, 1)
  connection.receive('clientbound_close_form', {})
  client.step()
  connection.receive('clientbound_close_form', {})
  client.step()
  const open = () => client.forms.current
  assert.equal(open(), undefined)
  receive(3)
  const form = open()
  assert.ok(form?.kind === 'custom_form')
  form.submit([5, 0.5, true])
  assert.deepEqual(answers(), [[2, 'busy'], [1, 'closed'], [3, '[5.0,0.5,true]\n']])
})

test('the settings are asked for', () => {
  const { connection, client } = joined('1.26.70')
  client.forms.openSettings()
  assert.deepEqual(connection.names(), ['server_settings_request'])
})

/** A client that a script shows a screen, with the values that the server has written for it. */
function scripted (version: string, kind: string, updates: object[]) {
  const { connection, client } = joined(version)
  connection.receive('clientbound_data_store', { updates })
  connection.receive('clientbound_data_driven_ui_show_screen', { screen_id: `minecraft:${kind}`, form_id: 5, data_instance_id: 12 })
  connection.sent.length = 0
  return { connection, client, said: () => connection.sent.splice(0).map(({ params }) => params) }
}

test('a button of a script\'s screen counts on from what the server has written, and closes a message box', () => {
  const { client, said } = scripted('1.26.70', 'message_box', [{ change_type: 'change', name: 'minecraft.message_box_data_12.button1.onClick', update_count: 1 }])
  client.forms.press('button1')
  assert.deepEqual(said(), [
    { name: 'minecraft.message_box_data_12.button1.onClick', data: { type: 'double', value: 1 }, update_count: 2 },
    { form_id: 5, close_reason: 'clientcanceled' }
  ])
  assert.throws(() => { client.forms.press('button1') }, /No screen of a script is open/)
})

test('until 1.26.60 the screen has a count of its own, and a button of a custom form leaves it open', () => {
  const data = { name: 'minecraft', property: 'custom_form_data_12' }
  const { client, said } = scripted('1.26.60', 'custom_form', [{ change_type: 'change', ...data, update_count: 1 }, { change_type: 'update', ...data, path: 'layout[8].onClick', update_count: 1, path_update_count: 3 }])
  client.forms.press('layout[8]')
  const pressed = { ...data, data_type: 'double', data: 1, update_count: 1 }
  assert.deepEqual([said(), client.forms.script?.id], [[{ ...pressed, path: 'layout[8].onClick', path_update_count: 4 }], 5])
  client.forms.press('closeButton')
  assert.deepEqual([said(), client.forms.script], [[{ ...pressed, path: 'closeButton.onClick', path_update_count: 1 }, { form_id: 5, close_reason: 'clientcanceled' }], undefined])
})

test('who is sent to another server closes the screen of a script', () => {
  const { connection, client, said } = scripted('1.26.60', 'message_box', [])
  for (let i = 0; i < 2; i++) connection.receive('transfer', { server_address: 'localhost', port: 19132, reload_world: false })
  assert.deepEqual([said(), client.forms.script], [[{ form_id: 5, close_reason: 'clientcanceled' }], undefined])
})

test('the server closes a script\'s screen by its id or whatever is open, and takes the values back', () => {
  const { connection, client, said } = scripted('1.26.70', 'custom_form', [{ change_type: 'change', name: 'minecraft.custom_form_data_12.title', update_count: 1 }, { change_type: 'update', name: 'x', path: 'y', update_count: 2 }])
  const close = (id?: number) => { connection.receive('clientbound_data_driven_ui_close_screen', { form_id: id }); return said() }
  assert.deepEqual([close(4), close(5), close()], [[], [{ form_id: 5, close_reason: 'programmaticclose' }], []])
  connection.receive('clientbound_data_driven_ui_show_screen', { screen_id: 'minecraft:custom_form', form_id: 6, data_instance_id: 1 })
  assert.deepEqual(close(), [{ form_id: 6, close_reason: 'programmaticclose' }])
  connection.receive('clientbound_data_store', { updates: [{ change_type: 'removal', name: 'minecraft.custom_form_data_12.title' }] })
  connection.receive('clientbound_data_store', {})
  assert.deepEqual([...client.state.forms.counts.keys()], ['x', 'x.y'])
  // 1.26.0 gives the screen no id
  connection.receive('clientbound_data_driven_ui_show_screen', { screen_id: 'minecraft:custom_form' })
  assert.equal(client.forms.script, undefined)
})
