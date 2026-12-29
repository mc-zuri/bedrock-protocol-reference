import assert from 'node:assert/strict'
import { test } from 'node:test'
import { joined } from '../../../test/support/fake.ts'

const PLACE = { position: { x: 0.5, y: 101, z: 2 }, velocity: { x: 0, y: 0, z: 0 }, pitch: 0, yaw: 0, head_yaw: 0, attributes: [] }
const NPC = -8589934590n
const metadata = [
  { key: 'nametag', type: 'string', value: 'NPC' }, { key: 'interact_text', type: 'string', value: 'Hello' },
  { key: 'url_tag', type: 'string', value: JSON.stringify([{ button_name: 'Go', mode: 0 }, { button_name: '', mode: 2 }]) }]
const words = { dialogue: '{"rawtext":[{"text":"one "},{"translate":"gui.yes"}]}\n', npc_name: 'Bob', screen_name: 'scene', action_json: '[{"button_name":"{\\"rawtext\\":[{\\"translate\\":\\"gui.no\\"}]}","mode":0},{"button_name":"","mode":1}]' }
const empty = { dialogue: '', npc_name: '', screen_name: '', action_json: '' }

function beside (known: object[]) {
  const { connection, client } = joined('1.26.70')
  connection.receive('add_entity', { unique_id: NPC, runtime_id: 2n, entity_type: 'minecraft:npc', ...PLACE, metadata: known })
  connection.receive('add_entity', { unique_id: 5n, runtime_id: 3n, entity_type: 'minecraft:cow', ...PLACE, metadata: [] })
  const said = () => { client.step(); return connection.sent.splice(0).flatMap(p => p.name === 'npc_request' ? [[p.params.request_type, p.params.scene_name]] : []) }
  const speaks = (params: object, action = 'open', id = NPC) => { connection.receive('npc_dialogue', { entity_id: id, action_type: action, ...params }) }
  said()
  return { client, said, speaks }
}

test('an NPC says what is in the packet, or what is known of it', () => {
  const { client, said, speaks } = beside(metadata)
  speaks(words)
  assert.deepEqual([said(), client.state.forms.npc], [[['execute_opening_commands', 'scene']], { entityId: 2n, scene: 'scene', name: 'Bob', text: 'one Yes', buttons: ['No'] }])
  speaks(empty)
  assert.deepEqual([said(), client.state.forms.npc], [[['execute_closing_commands', 'scene'], ['execute_opening_commands', '']], { entityId: 2n, scene: '', name: 'NPC', text: 'Hello', buttons: ['Go'] }])
  speaks(empty, 'close')
  assert.deepEqual([said(), client.state.forms.npc], [[['execute_closing_commands', '']], undefined])
  speaks(empty, 'close')
  assert.deepEqual(said(), [])
})

test('an NPC of which nothing is known says nothing, and one that is not there does not speak', () => {
  const { client, said, speaks } = beside([])
  speaks(empty)
  assert.deepEqual(client.state.forms.npc, { entityId: 2n, scene: '', name: '', text: '', buttons: [] })
  speaks(empty, 'close')
  said()
  speaks(words, 'open', 99n)
  assert.deepEqual([said(), client.state.forms.npc], [[], undefined])
})
