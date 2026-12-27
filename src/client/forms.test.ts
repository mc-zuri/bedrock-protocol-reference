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
