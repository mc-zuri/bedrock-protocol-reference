// What the client sends and waits for. The clock is a manual one: no test waits for real time.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { RequestError, TimeoutError } from '../src/client.ts'
import { ManualClock, RealClock } from '../src/clock.ts'
import { CURSOR, own } from '../src/inventory.ts'
import { EMPTY, joined, settled, stack } from './fake.ts'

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

test('ManualClock: ticks only when told, and a listener can stop', async () => {
  const clock = new ManualClock()
  let ticks = 0
  const stop = clock.onTick(() => { ticks++ })
  await settled()
  assert.equal(ticks, 0)
  await clock.tick(3)
  stop()
  await clock.tick()
  assert.deepEqual([ticks, clock.now], [3, 4])
})

test('RealClock: ticks by itself', async () => {
  const clock = new RealClock(1)
  await new Promise<void>(resolve => { const stop = clock.onTick(() => { if (clock.now === 3) { stop(); resolve() } }) })
  assert.equal(clock.now, 3)
})

const sourceOf = (action: object | undefined): unknown => action && 'source' in action && typeof action.source === 'object' && action.source && 'stack_id' in action.source ? action.source.stack_id : undefined
