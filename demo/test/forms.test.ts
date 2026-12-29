import assert from 'node:assert/strict'
import { test } from 'node:test'
import { joined } from '../../test/support/fake.ts'
import { answerForm, formView } from '../server/forms.ts'
import { picturesOf } from '../server/items.ts'

const pictures = picturesOf({ 'items/apple': 'a.png', 'textures/entity/npc': 'n.png' })

function asked (form: object, name = 'modal_form_request') {
  const { connection, client } = joined('1.26.70')
  connection.receive(name as 'modal_form_request', { form_id: 3, data: JSON.stringify({ title: 'T', ...form }) })
  connection.sent.length = 0
  return { client, view: () => formView(client, pictures), said: () => connection.sent.splice(0).map(({ params }) => params as object) }
}

test('a form names pictures of the game, or of the web', () => {
  assert.deepEqual([['path', 'textures/items/apple'], ['path', 'textures/items/apple.png'], ['path', 'textures/entity/npc'], ['path', '../x'], ['url', 'https://x/y.png'], ['url', 'file:///c:/x']].map(([type, data]) => pictures({ type: type!, data: data! })),
    ['/textures/a.png', '/textures/a.png', '/textures/n.png', undefined, 'https://x/y.png', undefined])
})

test('the buttons of a form have their numbers and pictures, and one is pressed once', () => {
  const { client, view, said } = asked({ type: 'form', content: 'C', elements: [{ type: 'label', text: 'L' }, { type: 'button', text: 'A', image: { type: 'path', data: 'textures/items/apple' } }, { type: 'divider', text: '' }, { type: 'button', text: 'B' }] })
  assert.deepEqual(view(), { key: 'form 3', kind: 'action', title: 'T', body: 'C', parts: [{ type: 'label', text: 'L' }, { type: 'button', text: 'A', press: 0, picture: '/textures/a.png' }, { type: 'divider' }, { type: 'button', text: 'B', press: 1 }] })
  answerForm(client, 'form 2', { press: 1 })
  assert.deepEqual(said(), [])
  answerForm(client, 'form 3', { press: 1 })
  answerForm(client, 'form 3', { press: 1 })
  assert.deepEqual([said().map(params => 'data' in params && params.data), view()], [['1\n'], null])
})

test('a question, a form to fill in and the page of the settings are answered', () => {
  const data = (said: object[]) => said.map(params => 'data' in params && params.data)
  const question = asked({ type: 'modal', content: 'Sure?', button1: 'Yes', button2: 'No' })
  assert.deepEqual(question.view()?.parts.map(part => 'text' in part && part.text), ['Yes', 'No'])
  answerForm(question.client, 'form 3', { press: 0 })
  assert.deepEqual(data(question.said()), ['true\n'])

  const content = [{ type: 'label', text: 'L' }, { type: 'toggle', text: 'On' }, { type: 'slider', text: 'S', min: 1, max: 5 }, { type: 'input', text: 'I', placeholder: 'P' }, { type: 'dropdown', text: 'D', options: ['a'] }, { type: 'step_slider', text: 'X', steps: ['b'] }]
  const fields = asked({ type: 'custom_form', content })
  assert.deepEqual([fields.view()?.submit, fields.view()?.parts.map(part => 'value' in part ? part.value : null)], ['Submit', [null, false, 1, '', 0, 0]])
  answerForm(fields.client, 'form 3', { values: [null, true, 2, 'x', 0, 0] })
  assert.deepEqual(data(fields.said()), ['[null,true,2.0,"x",0,0]\n'])

  const settings = asked({ type: 'custom_form', submit: 'Save', content: [] }, 'server_settings_response')
  assert.deepEqual([settings.view()?.key, settings.view()?.submit], ['settings 3', 'Save'])
  answerForm(settings.client, 'settings 3', null)
  assert.equal(settings.view(), null)
})

test('an NPC and the screen of a script are shown, pressed and closed', () => {
  const { connection, client } = joined('1.26.70'), view = () => formView(client, pictures)
  assert.equal(view(), null)
  connection.receive('add_entity', { unique_id: 7n, runtime_id: 2n, entity_type: 'minecraft:npc', position: { x: 0, y: 101, z: 2 }, velocity: { x: 0, y: 0, z: 0 }, pitch: 0, yaw: 0, head_yaw: 0, attributes: [], metadata: [] })
  connection.receive('npc_dialogue', { entity_id: 7n, action_type: 'open', dialogue: 'Hello', npc_name: 'Bob', screen_name: 's', action_json: '[{"button_name":"A","mode":0}]' })
  const npc = view()!
  assert.deepEqual([npc.kind, npc.title, npc.body, npc.parts], ['npc', 'Bob', 'Hello', [{ type: 'button', text: 'A', press: 0 }]])
  answerForm(client, npc.key, { press: 0 })
  answerForm(client, npc.key, null)
  assert.equal(view(), null)

  const at = 'minecraft.custom_form_data_1', values = { title: 'S', 'layout.length': 2, 'layout[0].toggle_visible': true, 'layout[0].label': 'On', 'layout[1].button_visible': true, 'layout[1].label': 'Go' }
  connection.receive('clientbound_data_store', { updates: Object.entries(values).map(([name, value]) => ({ change_type: 'change', name: `${at}.${name}`, update_count: 1, new_value: { type: 'any', value } })) })
  connection.receive('clientbound_data_driven_ui_show_screen', { screen_id: 'minecraft:custom_form', form_id: 5, data_instance_id: 1 })
  assert.deepEqual(view(), { key: 'script 5', kind: 'script', title: 'S', body: '', parts: [{ type: 'toggle', text: 'On', value: false, off: true }, { type: 'button', text: 'Go', press: 0 }] })
  connection.sent.length = 0
  answerForm(client, 'script 5', { press: 0 })
  answerForm(client, 'script 5', null)
  assert.deepEqual([connection.names(), view()], [['serverbound_data_store', 'serverbound_data_store', 'serverbound_data_driven_screen_closed'], null])
})
