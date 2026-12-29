// The queue and the tick. The clock is a manual one: no test waits for real time.
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { test, type TestContext } from 'node:test'
import { Client, type ClientOptions, type ConnectOptions } from './client.ts'
import { ManualClock } from './clock.ts'
import { TimeoutError } from '../errors.ts'
import { BedrockPhysicsEngine } from '../physics/bedrock.ts'
import type { PhysicsEngine } from '../physics/types.ts'
import { columnAt, setBlock } from '../state/world.ts'
import { FakeConnection } from '../../test/support/fake-connection.ts'

const START = { entity_id: 1n, runtime_entity_id: 1n, player_gamemode: 'survival', player_position: { x: 0.5, y: 101.62, z: 0.5 }, itemstates: [] }

function joined (version = '1.21.42', options: ClientOptions = {}) {
  const connection = new FakeConnection(), clock = new ManualClock(), client = new Client(connection, version, { clock, ...options })
  connection.receive('start_game', START)
  return { connection, clock, client }
}

/** Physics that go half a block south in each tick, with these flags. */
const walks = (...flags: string[]): PhysicsEngine['step'] => ({ player: { position } }, { camera: { pitch, yaw } }) => ({
  pitch,
  yaw,
  head_yaw: yaw,
  position: { ...position, z: position.z + 0.5 },
  delta: { x: 0, y: 0, z: 0.5 },
  move_vector: { x: 0, z: 1 },
  analogue_move_vector: { x: 0, z: 1 },
  raw_move_vector: { x: 0, z: 1 },
  camera_orientation: { x: 0, y: 0, z: 1 },
  interact_rotation: { x: pitch, z: yaw },
  input_data: flags
})

test('packets wait for the tick, and come into the state in their order', async () => {
  const { connection, clock, client } = joined(), seen: string[] = []
  client.addSystem(() => { seen.push(`tick at ${client.state.player.position.y}`) })
  connection.receive('move_player', { runtime_id: 1, position: { x: 5, y: 80, z: 5 } })
  void client.tick().then(() => { seen.push('woken') })
  assert.deepEqual([seen, client.state.player.entityId], [[], 0n])
  await clock.tick()
  assert.deepEqual([seen, client.state.player.entityId], [['tick at 80', 'woken'], 1n])
})

test('the player sends its input every tick from the spawn on, and confirms a teleport once', async () => {
  const { connection, clock, client } = joined()
  await clock.tick()
  assert.deepEqual(connection.names(), [])
  connection.emit('spawn')
  assert.deepEqual(connection.names(), ['serverbound_loading_screen', 'serverbound_loading_screen'])
  await clock.tick()
  connection.receive('move_player', { runtime_id: 1, position: { x: 5, y: 80, z: 5 } })
  await clock.tick(2)
  const inputs = connection.sent.flatMap(p => p.name === 'player_auth_input' ? [p.params] : [])
  assert.deepEqual(inputs.map(p => p.tick), [0n, 1n, 2n])
  assert.deepEqual(inputs.map(p => p.position.y), [101.62, 80, 80])
  assert.deepEqual(inputs.map(p => p.input_data && !Array.isArray(p.input_data) && 'handled_teleport' in p.input_data && p.input_data.handled_teleport), [false, true, false])
  client.disconnect()
  await clock.tick(5)
  assert.deepEqual([client.state.player.tick, connection.closed], [3n, true])
})

test('no loading screen before 1.21.20', () => {
  const { connection, client } = joined('1.20.80')
  connection.emit('spawn')
  assert.deepEqual([connection.names(), client.spawned, client.state.player.entityId], [[], true, 1n])
})

test('until: the value, or an error after so many ticks', async () => {
  const { clock, client } = joined()
  assert.equal(await client.until(() => 5, 'five'), 5)
  const errors: unknown[] = []
  client.until(() => false, 'nothing', { ticks: 3 }).catch((error: unknown) => { errors.push(error) })
  client.until(() => { if (client.state.player.entityId) throw new Error('a mistake') }, 'nothing').catch((error: unknown) => { errors.push(error) })
  await clock.tick(2)
  assert.deepEqual(errors.map(String), ['Error: a mistake'])
  await clock.tick()
  assert.ok(errors[1] instanceof TimeoutError)
  assert.equal(errors[1].message, 'Waited 3 ticks for nothing')
})

test('two that wait at once do not make the time pass faster', async () => {
  const { clock, client } = joined(), done: number[] = []
  for (const ticks of [2, 3]) void client.wait(ticks).then(() => { done.push(ticks) })
  await clock.tick()
  assert.deepEqual(done, [])
  await clock.tick()
  assert.deepEqual(done, [2])
  await clock.tick()
  assert.deepEqual(done, [2, 3])
})

test('all that waits ends when the connection does, and what came before it still counts', async () => {
  for (const [event, value, message] of [['kick', { message: 'bye' }, /Kicked: bye/], ['disconnect', { reason: 'full' }, /Disconnected: full/], ['close', undefined, /closed/], ['error', new Error('reset'), /reset/]] as const) {
    const { connection, client } = joined()
    const known = client.until(() => client.state.player.entityId, 'the player'), never = assert.rejects(client.wait(5), message)
    connection.emit(event, value)
    connection.emit('close')
    assert.equal(await known, 1n)
    await never
    assert.throws(() => client.send('player_auth_input', {} as never), message)
    await assert.rejects(client.tick(), message)
  }
  const { connection, client } = joined()
  connection.emit('kick', {})
  assert.match(client.closed?.message ?? '', /Kicked/)
  const other = joined()
  other.connection.emit('disconnect', {})
  assert.match(other.client.closed?.message ?? '', /Disconnected/)
})

test('join: in the world, or the connection is closed', async () => {
  const { connection, clock, client } = joined()
  const joining = client.join()
  connection.emit('spawn')
  await clock.tick()
  assert.equal(await joining, client)
  const late = joined('1.21.42', { limits: { spawn: 2 } })
  const failed = assert.rejects(late.client.join(), /Waited 2 ticks for the spawn/)
  await late.clock.tick(2)
  await failed
  assert.ok(late.connection.closed)
})

test('without a clock it is a real one', async () => {
  const connection = new FakeConnection(), client = new Client(connection, '1.21.42')
  await client.tick()
  client.disconnect()
})

test('what cannot be read, and what a handler or a system fails at, is kept, and the client goes on', () => {
  const { connection, client } = joined()
  client.addSystem(() => { throw new Error('a mistake') })
  connection.emit('error', new Error('Read error for x: y'))
  connection.receive('container_open', { window_type: 99, runtime_entity_id: 0n })
  client.step()
  assert.deepEqual([client.problems.map(e => e.message), client.closed, client.state.player.entityId], [['Read error for x: y', 'a mistake', 'Unknown window type 99'], undefined, 1n])
})

function servers (t: TestContext): FakeConnection[] {
  const made: FakeConnection[] = []
  const bedrock = createRequire(import.meta.url)('bedrock-protocol') as { createClient: () => FakeConnection }
  t.mock.method(bedrock, 'createClient', () => { const connection = new FakeConnection(); made.push(connection); return connection })
  return made
}

test('connect: the player is there when the server has spawned it, or the connection is closed', async t => {
  const connections = servers(t), options = { host: 'localhost', port: 19132, version: '1.21.42' }, clock = new ManualClock()
  const joining = Client.connect({ ...options, clock })
  connections[0]?.emit('spawn')
  await clock.tick()
  const client = await joining
  assert.equal(client.spawned, true)
  client.disconnect()
  const failed = assert.rejects(Client.connect({ ...options, clock, limits: { spawn: 2 } }), /Waited 2 ticks for the spawn/)
  await clock.tick(2)
  await failed
  assert.deepEqual([connections[1]?.closed, connections[1]?.names()], [true, []])
})

test('connect: the player has the physics of the game, or another one, or none', async t => {
  const connections = servers(t), options = { host: 'localhost', port: 19132, version: '1.21.42' }, engine: PhysicsEngine = { step: () => undefined }
  const physicsOf = async (more: Pick<ConnectOptions, 'physics'>) => {
    const clock = new ManualClock(), joining = Client.connect({ ...options, clock, ...more })
    connections.at(-1)?.emit('spawn')
    await clock.tick()
    const client = await joining
    client.disconnect()
    return client.internals.physics
  }
  assert.ok(await physicsOf({}) instanceof BedrockPhysicsEngine)
  assert.deepEqual([await physicsOf({ physics: engine }), await physicsOf({ physics: false })], [engine, undefined])
})

test('connect: its own options are not those of the connection', async t => {
  const made: object[] = [], connection = new FakeConnection(), clock = new ManualClock()
  const bedrock = createRequire(import.meta.url)('bedrock-protocol') as { createClient: (options: object) => FakeConnection }
  t.mock.method(bedrock, 'createClient', (options: object) => { made.push(options); return connection })
  const own = { clock, limits: {}, physics: undefined, chunkCache: false, loading: {}, time: () => 0 }
  const joining = Client.connect({ host: 'localhost', port: 19132, version: '1.21.42', ...own })
  connection.emit('spawn')
  await clock.tick()
  ;(await joining).disconnect()
  assert.deepEqual(Object.keys(own).filter(name => name in made[0]!), [])
})

test('a click names the block that the world has', async () => {
  const connection = new FakeConnection(), clock = new ManualClock(), client = new Client(connection, '1.21.42', { clock, limits: { answer: 1, click: 1, clickAgain: 1 } })
  const position = { x: 1, y: 2, z: 3 }
  connection.receive('start_game', { entity_id: 1n, runtime_entity_id: 1n, itemstates: [] })
  client.step()
  const stone = client.state.globals.registry.blocksByName['stone']?.defaultState ?? 0
  columnAt(client.state.world, 0, 0)
  setBlock(client.state.world, position, stone)
  const opened = assert.rejects(client.openBlock(position, 'container'), /to open/)
  await clock.tick(4)
  await opened
  const blocks = connection.sent.flatMap(({ name, params }) => name === 'inventory_transaction' && params.transaction.transaction_data && 'block_runtime_id' in params.transaction.transaction_data ? [params.transaction.transaction_data.block_runtime_id] : [])
  assert.deepEqual(blocks, [stone, stone])
})

test('disposing a client disconnects it synchronously or asynchronously', async () => {
  const first = new FakeConnection(), second = new FakeConnection(), clock = new ManualClock()
  {
    using _sync = new Client(first, '1.21.42', { clock })
  }
  {
    await using _async = new Client(second, '1.21.42', { clock })
  }
  assert.deepEqual([first.closed, second.closed], [true, true])
})

test('spawn handshake runs on play_status player_spawn with aim assist and chunkCache, and is idempotent on spawn', () => {
  const { connection, client } = joined('1.21.70', { chunkCache: true })
  connection.receive('play_status', { status: 'player_spawn' })
  assert.deepEqual(connection.names(), ['client_cache_status', 'serverbound_loading_screen', 'client_camera_aim_assist', 'serverbound_loading_screen'])
  connection.emit('spawn')
  assert.equal(client.spawned, true)
  assert.equal(connection.names().length, 4)
})

test('physics engine receives inbound packets before stepping, and client-authority sends move_player', async () => {
  const seen: string[] = []
  const { connection, clock } = joined('1.21.42', {
    physics: {
      handlePacket: packet => { seen.push(packet.name) },
      step: walks('up', 'vertical_collision')
    }
  })
  connection.emit('spawn')
  connection.sent.length = 0
  await clock.tick()
  assert.deepEqual([seen, connection.names()], [['start_game'], ['player_auth_input']])
  const sentInput = connection.sent[0]
  assert.ok(sentInput?.name === 'player_auth_input')
  assert.equal(sentInput.params.position.z, 1)

  // under client authority, sends move_player when moving and nothing while standing still
  connection.receive('set_movement_authority', { movement_authority: 'client' })
  connection.sent.length = 0
  await clock.tick()
  assert.deepEqual(connection.names(), ['move_player'])

  // standing still without physics changing position/rotation sends nothing; changing look sends move_player
  const still = joined('1.21.42')
  still.connection.receive('set_movement_authority', { movement_authority: 'client' })
  still.connection.emit('spawn')
  still.connection.sent.length = 0
  await still.clock.tick()
  assert.deepEqual(still.connection.names(), ['move_player'])
  still.connection.sent.length = 0
  await still.clock.tick()
  assert.deepEqual(still.connection.names(), [])
  still.client.input.look(5, 10)
  await still.clock.tick()
  assert.deepEqual(still.connection.names(), ['move_player'])
})

test('before 1.20.50 sends move_player at spawn and on landing before player_auth_input', async () => {
  const { connection, clock, client } = joined('1.20.40')
  connection.emit('spawn')
  assert.deepEqual(connection.names(), ['move_player'])
  connection.sent.length = 0

  // airborne -> stays quiet besides player_auth_input
  client.state.player.onGround = false
  await clock.tick()
  assert.deepEqual(connection.names(), ['player_auth_input'])
  connection.sent.length = 0

  // landing transition (false -> true) emits move_player(on_ground=true, tick=0n) right before player_auth_input
  client.state.player.onGround = true
  await clock.tick()
  assert.deepEqual(connection.names(), ['move_player', 'player_auth_input'])
  const [mp] = connection.sent
  assert.ok(mp?.name === 'move_player')
  assert.deepEqual([mp.params.mode, mp.params.on_ground, mp.params.tick], ['normal', true, 0n])

  // staying on ground next tick sends only player_auth_input
  connection.sent.length = 0
  await clock.tick()
  assert.deepEqual(connection.names(), ['player_auth_input'])
})

test('the bar of a boss that the client knows is answered', () => {
  const { connection, client } = joined('1.21.93')
  connection.emit('spawn')
  client.state.player.bosses.push({ id: 20n, title: 'Dragon', shown: true })
  client.step()
  assert.ok(connection.names().includes('boss_event'))
  assert.deepEqual(client.state.player.bosses, [])
})

test('until 1.20.30 a player that begins to fly asks for it before its input', async () => {
  const { connection, clock } = joined('1.19.80', { physics: { step: walks('start_flying') } })
  await clock.tick()
  connection.emit('spawn')
  connection.sent.length = 0
  await clock.tick()
  assert.deepEqual(connection.names(), ['request_ability', 'player_auth_input'])
})

test('a camera that the server takes, and gives back, clears the aim assist', async () => {
  const cleared = async (version: string) => {
    const { connection, clock } = joined(version)
    connection.emit('spawn')
    await clock.tick()
    connection.sent.length = 0
    connection.receive('camera_instruction', { instruction_set: { runtime_id: 3 } })
    connection.receive('camera_instruction', { clear: true })
    await clock.tick(2)
    return connection.sent.flatMap(({ name, params }) => name === 'client_camera_aim_assist' ? [params.allow_aim_assist] : [])
  }
  assert.deepEqual([await cleared('1.21.42'), await cleared('1.26.60')], [[], [true, false]])
})
