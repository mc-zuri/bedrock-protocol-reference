// What the client sends and waits for. The clock is a manual one: no test waits for real time.
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { test } from 'node:test'
import { ManualClock } from '@bedrock-reference/core'
import { root } from '@bedrock-reference/core/nbt'
import { InventoryClient, RequestError, TimeoutError } from './client.ts'
import { CURSOR, own } from './inventory.ts'
import { createState } from './state.ts'
import { EMPTY, FakeServer, joined, playing, settled, stack } from '../test/fake.ts'

const BLOCK = { x: 1, y: 100, z: 2 }

test('a request waits for the answer to the one before it, and uses its stack ids', async () => {
  const { connection, client } = joined()
  const first = client.move(own(0), CURSOR, 4), second = client.move(CURSOR, own(1))
  await settled()
  assert.deepEqual(connection.requests().map(r => r.request_id), [-1])
  assert.equal(sourceOf(connection.requests()[0]?.actions[0]), 7)
  connection.answer(-1, [['hotbar', 0, 6, 7], ['cursor', 0, 4, 9]])
  await first
  await settled()
  assert.deepEqual(connection.requests().map(r => r.request_id), [-1, -3])
  assert.equal(sourceOf(connection.requests()[1]?.actions[0]), 9)
  connection.answer(-3, [['cursor', 0, 0, 0], ['hotbar', 1, 4, 9]])
  await second
  assert.equal(client.inventory.at(CURSOR), undefined)
  assert.deepEqual([client.inventory.at(own(0))?.count, client.inventory.at(own(1))?.count], [6, 4])
})

test('a refused request changes nothing, and the next one is sent', async () => {
  const { connection, client } = joined()
  const refused = assert.rejects(client.move(own(0), CURSOR), (error: unknown) => error instanceof RequestError && error.status === 49 && /FailedToValidateSrcSlot/.test(error.message))
  await settled()
  connection.answer(-1, [], 49)
  await refused
  assert.equal(client.inventory.at(own(0))?.count, 10)
  const next = client.move(own(0), CURSOR)
  await settled()
  assert.equal(connection.requests()[1]?.request_id, -3)
  connection.answer(-3, [['cursor', 0, 10, 7]])
  await next
})

test('an answer that does not come is a TimeoutError after limits.answer ticks, and the next request is sent', async () => {
  const { connection, client, clock } = joined('1.21.42', { limits: { answer: 3 } })
  const errors: string[] = []
  client.move(own(0), CURSOR).catch((e: unknown) => { errors.push(e instanceof TimeoutError ? e.message : 'another error') })
  await settled()
  await clock.tick(2)
  assert.deepEqual(errors, [])
  await clock.tick()
  assert.deepEqual(errors, ['Waited 3 ticks for the answer to take'])
  const next = client.move(own(0), CURSOR)
  await settled()
  connection.answer(-3, [['cursor', 0, 10, 7]])
  await next
})

test('an action that cannot be made sends nothing', async () => {
  const { connection, client } = joined()
  await assert.rejects(client.move(own(5), CURSOR), /5 is empty|has nothing/)
  assert.deepEqual(connection.sent, [])
})

test('the player sends its input every tick, and confirms a teleport once', async () => {
  const { connection, client, clock } = joined()
  client.start()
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
  assert.equal(client.state.tick, 3n)
  assert.ok(connection.closed)
})

test('no loading screen before 1.21.20', () => {
  const { connection, client } = joined('1.20.80')
  client.start()
  assert.deepEqual(connection.names(), [])
})

test('a block opens at the first click when the server says so, and a chest when its contents have come', async () => {
  const { connection, client } = joined()
  const opening = client.openBlock(BLOCK)
  let open = false
  void opening.then(() => { open = true })
  await settled()
  connection.receive('container_open', { window_id: 3, window_type: 'container', coordinates: BLOCK, runtime_entity_id: -1n })
  await settled()
  assert.equal(open, false)
  connection.receive('inventory_content', { window_id: 3, input: [EMPTY, stack('diamond', 5, 20)] })
  assert.equal((await opening).type, 'container')
  assert.equal(client.inventory.at({ container: 'container', slot: 1 })?.name, 'diamond')
  assert.equal(connection.names().filter(n => n === 'inventory_transaction').length, 1)
})

test('a click that named the wrong block is repeated after limits.clickAgain ticks, with the right one', async () => {
  const { connection, client, clock } = joined()
  const clicks = () => connection.sent.flatMap(p => p.name === 'inventory_transaction' ? [JSON.stringify(p.params, (_k, v: unknown) => typeof v === 'bigint' ? Number(v) : v)] : [])
  const opening = client.openBlock(BLOCK)
  await settled()
  connection.receive('update_block', { position: BLOCK, block_runtime_id: 1234 })
  await settled()
  await clock.tick(client.limits.clickAgain - 1)
  assert.equal(clicks().length, 1)
  await clock.tick()
  assert.equal(clicks().length, 2)
  assert.match(clicks()[1] ?? '', /"block_runtime_id":1234/)
  connection.receive('container_open', { window_id: 3, window_type: 'anvil', coordinates: BLOCK, runtime_entity_id: -1n })
  assert.equal((await opening).type, 'anvil')
})

test('closing waits for the server, and opening closes what is open', async () => {
  const { connection, client } = joined()
  connection.receive('container_open', { window_id: 3, window_type: 'anvil', coordinates: BLOCK, runtime_entity_id: -1n })
  const opening = client.openInventory()
  await settled()
  assert.deepEqual(connection.names(), ['container_close'])
  connection.receive('container_close', { window_id: 3 })
  await settled()
  assert.deepEqual(connection.names(), ['container_close', 'interact'])
  connection.receive('container_open', { window_id: 1, window_type: 'inventory', coordinates: BLOCK, runtime_entity_id: 1n })
  assert.equal((await opening).type, 'inventory')
})

test('all that waits ends when the connection does', async () => {
  for (const [event, value, message] of [['kick', { message: 'bye' }, /Kicked: bye/], ['disconnect', { reason: 'full' }, /Disconnected: full/], ['close', undefined, /closed/], ['error', new Error('reset'), /reset/]] as const) {
    const { connection, client } = joined()
    const request = assert.rejects(client.move(own(0), CURSOR), message)
    await settled()
    connection.emit(event, value)
    await request
    await assert.rejects(client.move(own(0), CURSOR), message)
  }
})

test('a packet that cannot be read is kept, and the client goes on', () => {
  const { connection, client } = joined()
  connection.emit('error', new Error('Read error for x: y'))
  assert.equal(client.unread.length, 1)
  assert.equal(client.closed, undefined)
})

const sourceOf = (action: object | undefined): unknown => action && 'source' in action && typeof action.source === 'object' && action.source && 'stack_id' in action.source ? action.source.stack_id : undefined

test('connect: the player is there when the server has spawned it, or the connection is closed', async t => {
  const connections: FakeServer[] = []
  const bedrock = createRequire(import.meta.url)('bedrock-protocol') as { createClient: () => FakeServer }
  t.mock.method(bedrock, 'createClient', () => { const connection = new FakeServer(); connections.push(connection); return connection })
  const options = { host: 'localhost', port: 19132, version: '1.21.42' }, clock = new ManualClock()
  const joining = InventoryClient.connect({ ...options, clock, state: createState({ selected: 4 }) })
  connections[0]?.emit('spawn')
  const client = await joining
  assert.deepEqual([connections[0]?.names()[0], client.state.selected], ['serverbound_loading_screen', 4])
  client.disconnect()
  const failed = assert.rejects(InventoryClient.connect({ ...options, clock, limits: { spawn: 2 } }), /Waited 2 ticks for the spawn/)
  await clock.tick(2)
  await failed
  assert.deepEqual([connections[1]?.closed, connections[1]?.names()], [true, []])
  // without a clock it is a real one
  const real = InventoryClient.connect(options)
  connections[2]?.emit('kick', {})
  await assert.rejects(real, /Kicked/)
})

test('swap, drop, take and what does not fit', async () => {
  const { client, at, sent } = playing('container', [[own(0), { name: 'stick', count: 10 }], [own(1), { name: 'diamond', count: 2 }], [{ container: 'container', slot: 3 }, { name: 'planks', count: 5 }]])
  await client.swap(own(0), own(1))
  await client.drop(own(1), 4)
  assert.deepEqual([at(own(0)), at(own(1)), at(await client.take({ container: 'container', slot: 3 }))], ['2 diamond', '6 stick', '5 planks'])
  assert.deepEqual(sent(), [['swap'], ['drop'], ['place']])
  await assert.rejects(client.put('egg', CURSOR), /The player has no 1 egg/)
})

test('closing puts back what a workstation has, and drops nothing that has room', async () => {
  const { connection, client, at, sent } = playing('anvil', [[CURSOR, { name: 'stick', count: 3 }], [{ container: 'anvil_input', slot: 1 }, { name: 'diamond', count: 1 }]])
  await client.close()
  assert.deepEqual([at(own(0)), at(own(1)), at(CURSOR), client.window], ['3 stick', '1 diamond', undefined, undefined])
  assert.deepEqual([sent(), connection.names().at(-1)], [[['place'], ['place']], 'container_close'])
})

test('closing stops when the server closes the screen first', async () => {
  const { connection, client } = playing('anvil', [[CURSOR, { name: 'stick', count: 3 }]])
  connection.accepts = false
  const closing = client.close()
  await settled()
  connection.receive('container_close', { window_id: 5 })
  connection.answer(-1, [['horse_equip', 99, 0, 0]])
  await closing
  assert.ok(!connection.names().includes('container_close'))
})

test('an entity: the player looks at it, points at it and clicks it', async () => {
  const { connection, client } = joined()
  connection.receive('add_entity', { runtime_id: 9n, unique_id: 90n, entity_type: 'minecraft:villager_v2', position: { x: 0.5, y: 101.62, z: 9 } })
  const opening = client.openEntity(9n)
  await settled()
  assert.deepEqual(connection.names(), ['player_auth_input', 'interact', 'inventory_transaction'])
  connection.receive('update_trade', { window_id: 6, window_type: 'trading', villager_unique_id: 90n, offers: root({}) })
  assert.equal((await opening).type, 'trading')
  assert.equal(client.state.rotation.yaw + 0, 0)
  client.clickEntity(10n) // one that is not known is not looked at
  assert.deepEqual(connection.names().slice(3), ['interact', 'inventory_transaction'])
})

test('a click on a block before 1.19 comes with a player_action, and is made again when nothing is answered', async () => {
  const { connection, client, clock } = joined('1.18.30')
  const opening = assert.rejects(client.openBlock(BLOCK), /Waited 100 ticks for the block at 1 100 2 to open/)
  await settled()
  const click = ['player_auth_input', 'inventory_transaction', 'player_action']
  assert.deepEqual(connection.names(), click)
  await clock.tick(client.limits.click + client.limits.clickAgain)
  assert.deepEqual(connection.names(), [...click, ...click])
  await clock.tick(client.limits.answer)
  await opening
})

test('a click is not made again when the screen has opened late, or the connection has ended', async () => {
  const { connection, client, clock } = joined()
  const opening = client.openBlock(BLOCK)
  await settled()
  await clock.tick(client.limits.click + 1)
  connection.receive('container_open', { window_id: 3, window_type: 'anvil', coordinates: BLOCK, runtime_entity_id: -1n })
  await clock.tick(client.limits.clickAgain)
  assert.equal((await opening).type, 'anvil')
  assert.equal(connection.names().filter(n => n === 'inventory_transaction').length, 1)
  const other = joined()
  const ended = assert.rejects(other.client.openBlock(BLOCK), /closed/)
  await settled()
  other.connection.emit('close')
  await ended
})

test('the item in the hand: another one is taken, and used', () => {
  const { connection, client } = joined()
  client.select(4)
  client.useItem()
  assert.deepEqual([client.state.selected, connection.names()], [4, ['mob_equipment', 'inventory_transaction']])
})

test('wait: so many ticks', async () => {
  const { client, clock } = joined()
  let waited = false
  void client.wait(2).then(() => { waited = true })
  await clock.tick()
  assert.equal(waited, false)
  await clock.tick()
  assert.equal(waited, true)
})
