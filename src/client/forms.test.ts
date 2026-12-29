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
  await assert.rejects(wrongAction, /Expected an action form, got message/)
  open()?.cancel()

  const wrongMsg = client.forms.nextMessageForm()
  connection.receive('modal_form_request', { form_id: 5, data: JSON.stringify({ type: 'form', title: 'F', content: '', buttons: [] }) })
  await assert.rejects(wrongMsg, /Expected a message form, got action/)
  open()?.cancel()

  const wrongModal = client.forms.nextModalForm()
  connection.receive('modal_form_request', { form_id: 6, data: JSON.stringify({ type: 'form', title: 'F', content: '', buttons: [] }) })
  await assert.rejects(wrongModal, /Expected a modal form, got action/)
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
  assert.ok(form?.kind === 'modal')
  form.submit([5, 0.5, true])
  assert.deepEqual(answers(), [[2, 'busy'], [1, 'closed'], [3, '[5.0,0.5,true]\n']])
})

test('the settings are asked for', () => {
  const { connection, client } = joined('1.26.70')
  client.forms.openSettings()
  assert.deepEqual(connection.names(), ['server_settings_request'])
})

/** What the client answers to one form. */
function asked (form: object, version = '1.26.70') {
  const { connection, client } = joined(version)
  connection.receive('modal_form_request', { form_id: 1, data: JSON.stringify({ title: 'T', ...form }) })
  return { client, form: client.forms.current!, said: () => connection.sent.flatMap(p => p.name === 'modal_form_response' ? [p.params.data] : []) }
}

test('a button is pressed by its text or its number, and one that is not there is an error', () => {
  const elements = [{ type: 'header', text: 'H' }, { type: 'button', text: 'One' }, { type: 'divider', text: '' }, { type: 'button', text: { rawtext: [{ translate: 'item.apple.name' }] } }]
  const { form, said } = asked({ type: 'form', content: 'C', elements })
  assert.ok(form.kind === 'action')
  assert.deepEqual([form.content, form.elements.map(({ type }) => type), form.buttons.map(({ text }) => text)], ['C', ['header', 'button', 'divider', 'button'], ['One', 'Apple']])
  assert.throws(() => { form.select('Two') }, { code: 'not_possible', message: 'The form "T" has no "Two", but One, Apple' })
  assert.throws(() => { form.select(2) }, /has no 2/)
  form.select('Apple')
  assert.deepEqual(said(), ['1\n'])
})

test('a question has a text and two buttons', () => {
  const { form, said } = asked({ type: 'modal', content: 'Sure?', button1: 'Yes', button2: 'No' })
  assert.ok(form.kind === 'message')
  assert.deepEqual([form.title, form.content, form.button1, form.button2], ['T', 'Sure?', 'Yes', 'No'])
  assert.throws(() => { form.choose('Maybe') }, /has no "Maybe", but Yes, No/)
  form.choose('No')
  form.choose('Yes')
  assert.deepEqual(said(), ['false\n', 'true\n'])
})

test('a form is filled in by the texts of its fields, and the rest stays as it is', () => {
  const content = [
    { type: 'label', text: 'L' }, { type: 'header', text: 'H' }, { type: 'divider', text: '' }, { type: 'input', text: 'Name', default: 'Steve' }, { type: 'input', text: 'More' },
    { type: 'toggle', text: 'On' }, { type: 'toggle', text: 'Off', default: true }, { type: 'slider', text: 'Size', min: 1, max: 9 }, { type: 'slider', text: 'Part', min: 0, max: 1, default: 0.5 },
    { type: 'dropdown', text: 'Color', options: ['red', 'blue'], default: 1 }, { type: 'step_slider', text: 'Level', steps: ['low', 'high'] }]
  const { form, said } = asked({ type: 'custom_form', submit: 'Go', content })
  assert.ok(form.kind === 'modal')
  assert.deepEqual([form.submitText, form.fields.length], ['Go', content.length])
  form.submit()
  form.submit({ Name: 'Alex', Off: false, Size: 4, Color: 'red', Level: 1 })
  assert.throws(() => { form.submit({ Wrong: 1 }) }, /has no "Wrong", but Name, More, On, Off, Size, Part, Color, Level/)
  assert.throws(() => { form.submit({ Color: 'green' }) }, /has no "green", but red, blue/)
  assert.deepEqual(said(), ['[null,null,null,"Steve","",false,true,1.0,0.5,1,0]\n', '[null,null,null,"Alex","",false,false,4.0,0.5,0,1]\n'])
})

test('the page of the server for the settings is answered as a form, and does not stop one', () => {
  const { connection, client } = joined('1.26.70')
  const settings = () => client.forms.settings
  client.forms.openSettings()
  assert.equal(settings(), undefined)
  connection.receive('server_settings_response', { form_id: 7, data: JSON.stringify({ type: 'custom_form', title: 'Server', icon: { type: 'path', data: 'x' }, content: [{ type: 'toggle', text: 'Music' }] }) })
  assert.deepEqual([settings()?.title, client.forms.current], ['Server', undefined])
  settings()?.submit({ Music: true })
  assert.deepEqual([settings(), connection.sent.flatMap(p => p.name === 'modal_form_response' ? [[p.params.form_id, p.params.data]] : [])], [undefined, [[7, '[true]\n']]])
})

test('an NPC speaks: its buttons are pressed by text or number, and the player or the server ends it', async () => {
  const { connection, client } = joined('1.26.70')
  const said = () => connection.sent.splice(0).flatMap(p => p.name === 'npc_request' ? [[p.params.request_type, p.params.action_type]] : [])
  const speaks = (action: string) => { connection.receive('npc_dialogue', { entity_id: 7n, action_type: action, dialogue: 'Hello', npc_name: 'Bob', screen_name: 's', action_json: '[{"button_name":"A","mode":0},{"button_name":"B","mode":0}]' }) }
  connection.receive('add_entity', { unique_id: 7n, runtime_id: 2n, entity_type: 'minecraft:npc', position: { x: 0.5, y: 101, z: 2 }, velocity: { x: 0, y: 0, z: 0 }, pitch: 0, yaw: 0, head_yaw: 0, attributes: [], metadata: [] })
  const open = () => client.forms.npc?.name
  assert.equal(open(), undefined)
  const next = client.forms.nextNpc()
  speaks('open')
  client.step()
  const npc = await next
  assert.deepEqual([npc.name, npc.text, npc.buttons, open()], ['Bob', 'Hello', ['A', 'B'], 'Bob'])
  said()
  npc.select('B')
  npc.select(0)
  assert.throws(() => { npc.select('C') }, /The form "Bob" has no "C", but A, B/)
  assert.deepEqual(said(), [['execute_action', 'execute_action'], ['execute_action', 'set_actions']])
  npc.close()
  assert.deepEqual([said(), open()], [[['execute_closing_commands', 'set_actions']], undefined])
  speaks('open')
  npc.close()
  assert.equal(open(), 'Bob')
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

const TITLE = { key: 'title', value: { type: 'string', value: '{"rawtext":[{"translate":"gui.yes"}]}' } }
test('a message box of a script has its texts and buttons, and is closed without one', () => {
  const at = 'minecraft.message_box_data_12', change = (name: string, type: string, value: unknown) => ({ change_type: 'change', name: `${at}.${name}`, update_count: 1, new_value: { type, value } })
  const { client, said } = scripted('1.26.70', 'message_box', [
    change('title', 'string', 'Box'), change('body', 'string', 'Sure?'), change('button1.label', 'string', 'first'), change('button1.visible', 'bool', true), change('button1.onClick', 'double', 0),
    change('button2.label', 'string', 'second'), change('button2.visible', 'bool', true), change('button3.label', 'string', ''), change('button3.visible', 'bool', false)])
  const box = client.forms.script!
  assert.deepEqual([box.id, box.kind, box.title, box.body, box.elements], [5, 'message_box', 'Box', 'Sure?', [{ type: 'button', text: 'first' }, { type: 'button', text: 'second' }]])
  assert.throws(() => { box.select('third') }, /The form "Box" has no "third", but first, second/)
  box.select('second')
  assert.deepEqual(said(), [{ name: `${at}.button2.onClick`, data: { type: 'double', value: 1 }, update_count: 1 }, { form_id: 5, close_reason: 'clientcanceled' }])
  const other = scripted('1.26.70', 'message_box', [])
  other.client.forms.script!.close()
  assert.deepEqual([other.said(), other.client.forms.script], [[{ form_id: 5, close_reason: 'clientcanceled' }], undefined])
})

test('a custom form of a script changes while it is open', () => {
  const data = { name: 'minecraft', property: 'custom_form_data_12' }, map = (value: Record<string, unknown>): object => ({ type: 'map', value: Object.entries(value).map(([key, inner]) => ({ key, value: typeof inner === 'object' ? inner : { type: typeof inner, value: inner } })) })
  const layout = map({ length: 2, 0: map({ label_visible: true, text: 'old' }), 1: map({ button_visible: true, label: 'Go' }) })
  const { connection, client, said } = scripted('1.26.60', 'custom_form', [{ change_type: 'change', ...data, update_count: 1, new_value: { type: 'map', value: [TITLE, { key: 'layout', value: layout }] } }])
  const form = client.forms.script!
  assert.deepEqual([form.title, form.elements], ['Yes', [{ type: 'label', text: 'old' }, { type: 'button', text: 'Go' }]])
  connection.receive('clientbound_data_store', { updates: [{ change_type: 'update', ...data, path: 'layout[0].text', data_type: 'string', data: 'new', update_count: 1, path_update_count: 1 }] })
  assert.deepEqual(form.elements[0], { type: 'label', text: 'new' })
  form.select(0)
  form.close()
  assert.deepEqual(said().map(params => 'path' in params ? params.path : params), ['layout[1].onClick', 'closeButton.onClick', { form_id: 5, close_reason: 'clientcanceled' }])
})
