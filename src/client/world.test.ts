import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Client } from './client.ts'
import { ManualClock } from './clock.ts'
import { FakeConnection } from '../../test/support/fake-connection.ts'
import { VERSION } from '../../test/support/world.ts'
import { columnAt, setBlock } from '../state/world.ts'

function playing () {
  const connection = new FakeConnection(), client = new Client(connection, VERSION, { clock: new ManualClock() })
  return { connection, client, world: client.world }
}

test('what a block has besides its states', () => {
  const { connection, client, world } = playing(), nbt = { type: 'compound', name: '', value: {} }, position = { x: 1, y: 2, z: 3 }
  connection.receive('block_entity_data', { position, nbt })
  client.step()
  assert.deepEqual([world.blockEntityAt(position), world.blockEntityAt({ x: 0, y: 0, z: 0 })], [nbt, undefined])
})

const AT = { x: 1, y: 100, z: 2 }

test('the time goes on until the game rule stops it, and the weather, the difficulty and the spawn point are what the server says', () => {
  const { connection, client, world } = playing()
  const receive = (name: Parameters<typeof connection.receive>[0], params: object) => { connection.receive(name, params); client.step() }
  const rule = (value: boolean) => { receive('game_rules_changed', { rules: [{ name: 'doDayLightCycle', type: 'bool', value }] }) }
  assert.deepEqual([world.time, world.timeOfDay, world.isRaining, world.isThundering, world.spawnPoint], [undefined, undefined, false, false, undefined])
  receive('set_time', { time: 30000 })
  client.state.player.tick += 10n
  assert.deepEqual([world.time, world.timeOfDay], [30010, 6010])
  rule(false)
  client.state.player.tick += 10n
  assert.equal(world.time, 30010)
  rule(true)
  client.state.player.tick += 10n
  assert.equal(world.time, 30020)
  receive('set_difficulty', { difficulty: 3 })
  receive('level_event', { event: 'start_rain', position: AT, data: 65535 })
  receive('level_event', { event: 'start_thunder', position: AT, data: 65535 })
  receive('set_spawn_position', { spawn_type: 'player', player_position: AT, world_position: { x: -2147483648, y: 0, z: 0 }, dimension: 0 })
  assert.deepEqual([world.difficulty, world.isRaining, world.isThundering, world.spawnPoint], ['hard', true, true, { position: AT, dimension: 0 }])
})

test('findBlocks and canSee: what is near, and what is behind another block', () => {
  const { client, world } = playing(), { state } = client, id = (name: string) => state.globals.registry.blocksByName[name]!.defaultState!
  const wall = { x: 8, y: 101, z: 11 }, behind = { x: 8, y: 101, z: 12 }, slab = { x: 8, y: 101, z: 5 }
  state.player.position = { x: 8.5, y: 101.62, z: 8.5 }
  assert.equal(world.canSee(wall), false)
  columnAt(state.world, 0, 0)
  for (const [at, name] of [[wall, 'stone'], [behind, 'stone'], [slab, 'dirt']] as const) setBlock(state.world, at, id(name))
  assert.deepEqual([world.findBlocks('stone', { count: 1 }), world.findBlock('stone', { around: behind })?.position, world.findBlock('bedrock')], [[{ name: 'stone', states: {}, position: wall }], behind, undefined])
  assert.deepEqual([wall, behind, slab, { x: 8, y: 101, z: 9 }].map(at => world.canSee(at)), [true, false, true, true])
})

test('a block has its name, its states, and where it is', () => {
  const { client: { state }, world } = playing(), position = { x: 1, y: 100, z: 2 }, [id] = Object.entries(state.globals.registry.blockStatesByStateId).find(([, block]) => block?.name === 'oak_log' && block.states['pillar_axis']?.value === 'x')!
  columnAt(state.world, 0, 0)
  setBlock(state.world, position, Number(id))
  assert.deepEqual(world.blockAt(position), { name: 'oak_log', states: { pillar_axis: 'x' }, position })
})

test('copies what stands between two corners', () => {
  const { client, world } = playing(), { registry } = client.state.globals
  columnAt(client.state.world, 0, 0)
  setBlock(client.state.world, AT, registry.blocksByName['stone']!.defaultState!)
  assert.deepEqual(world.copy(AT, AT).at({ x: 0, y: 0, z: 0 })?.block, { name: 'stone', states: {} })
})
