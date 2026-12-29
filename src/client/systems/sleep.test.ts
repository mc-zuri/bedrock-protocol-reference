import assert from 'node:assert/strict'
import { test } from 'node:test'
import { joined } from '../../../test/support/fake.ts'
import { BedrockPhysicsEngine } from '../../physics/bedrock.ts'
import { columnAt, setBlock } from '../../state/world.ts'

const BED = { x: 2, y: 101, z: 0 }

function tired () {
  const { connection, clock, client } = joined('1.26.51', { physics: new BedrockPhysicsEngine() }), { world, globals: { registry } } = client.state
  columnAt(world, 0, 0)
  for (let x = 0; x < 6; x++) for (let z = 0; z < 6; z++) setBlock(world, { x, y: 100, z }, registry.blocksByName['stone']!.defaultState!)
  setBlock(world, BED, registry.blocksByName['bed']!.defaultState!)
  connection.emit('spawn')
  const lies = () => { connection.receive('set_entity_data', { runtime_entity_id: 1n, metadata: [{ key: 'player_flags', type: 'byte', value: 2 }, { key: 'player_bed_position', type: 'vec3i', value: BED }] }) }
  const wakes = () => { connection.receive('animate', { action_id: 'wake_up', runtime_entity_id: 1n }) }
  const actions = () => connection.sent.flatMap(({ name, params }) => name === 'player_action' ? [params.action] : []).filter(action => String(action).endsWith('sleeping'))
  const last = () => connection.sent.flatMap(({ name, params }) => name === 'player_auth_input' ? [params] : []).at(-1)!
  return { connection, clock, client, lies, wakes, actions, last }
}

test('the player lies still until the server wakes it, and then stands beside the bed', async () => {
  const { clock, client, lies, wakes, actions, last } = tired(), heard: string[] = []
  client.events.on('sleep', () => heard.push('sleep'))
  client.events.on('wake', () => heard.push('wake'))
  const sleeping = client.player.sleep(BED)
  lies()
  await sleeping
  await clock.tick(3)
  assert.deepEqual([client.player.isSleeping, actions(), last().position, last().delta], [true, ['start_sleeping'], { x: 2.5, y: 101.90625, z: 0.5 }, { x: 0, y: 0, z: 0 }])
  await assert.rejects(client.player.sleep(BED), /sleeps already/)
  wakes()
  assert.deepEqual([client.player.isSleeping, actions(), heard], [false, ['start_sleeping', 'stop_sleeping'], ['sleep', 'wake']])
  const { position: { x, y, z } } = last()
  assert.ok(Math.hypot(x - 2.5, z - 0.5) >= 1 && y > 102.5)
  await clock.tick(5)
  assert.equal(last().position.y.toFixed(2), '102.62')
})

test('getting up by oneself, and a bed that cannot be slept in', async () => {
  const { connection, client, lies, actions } = tired()
  assert.throws(() => { client.internals.interaction.wake() }, /does not sleep/)
  const refused = client.player.sleep(BED)
  connection.receive('text', { type: 'json', needs_translation: false, message: '{"rawtext":[{"translate":"tile.bed.respawnSet"}]}' })
  connection.receive('text', { type: 'json', needs_translation: false, message: '{"rawtext":[{"translate":"tile.bed.noSleep"}]}' })
  await assert.rejects(refused, /cannot sleep: tile\.bed\.noSleep/)
  lies()
  client.internals.interaction.wake()
  client.step()
  assert.deepEqual([client.player.isSleeping, actions()], [false, ['start_sleeping', 'stop_sleeping']])
})

test('the use key that goes up in the bed is told when the server has woken the player', async () => {
  const { connection, clock, client, lies, wakes } = tired(), told = () => connection.sent.flatMap(({ name, params }) => name === 'player_action' ? [params.action] : [])
  client.internals.interaction.clickBlock(BED)
  lies()
  await clock.tick(3)
  client.internals.interaction.wake()
  await clock.tick()
  assert.deepEqual(told().slice(-3), ['start_item_use_on', 'start_sleeping', 'stop_sleeping'])
  wakes()
  await clock.tick()
  assert.deepEqual(told().slice(-3), ['stop_sleeping', 'stop_sleeping', 'stop_item_use_on'])
})
