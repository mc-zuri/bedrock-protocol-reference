import assert from 'node:assert/strict'
import { test } from 'node:test'
import { settled } from './clock.ts'
import { TimeoutError } from '../errors.ts'
import { RequestError } from './stack-requests.ts'
import { ANVIL } from '../actions/slots.ts'
import { Draft } from '../state/draft.ts'
import { CURSOR, own, type Place } from '../state/inventory.ts'
import { EMPTY, joined, playing, recipe } from '../../test/support/fake.ts'

const sourceOf = (action: object | undefined): unknown => action && 'source' in action && typeof action.source === 'object' && action.source && 'stack_id' in action.source ? action.source.stack_id : undefined

test('a request waits for the answer to the one before it, and uses its stack ids', async () => {
  const { connection, client } = joined()
  const first = client.stacks.act('move', { from: own(0), to: CURSOR, count: 4 }), second = client.stacks.act('move', { from: CURSOR, to: own(1) })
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
  const refused = assert.rejects(client.stacks.act('move', { from: own(0), to: CURSOR }), (error: unknown) => error instanceof RequestError && error.status === 49 && /FailedToValidateSrcSlot/.test(error.message))
  await settled()
  connection.answer(-1, [], 49)
  await refused
  assert.equal(client.inventory.at(own(0))?.count, 10)
  const next = client.stacks.act('move', { from: own(0), to: CURSOR })
  await settled()
  assert.equal(connection.requests()[1]?.request_id, -3)
  connection.answer(-3, [['cursor', 0, 10, 7]])
  await next
})

test('an answer that does not come is a TimeoutError after limits.answer ticks, and the next request is sent', async () => {
  const { connection, client, clock } = joined('1.21.42', { limits: { answer: 3 } })
  const errors: string[] = []
  client.stacks.act('move', { from: own(0), to: CURSOR }).catch((e: unknown) => { errors.push(e instanceof TimeoutError ? e.message : 'another error') })
  await settled()
  await clock.tick(2)
  assert.deepEqual(errors, [])
  await clock.tick()
  assert.deepEqual(errors, ['Waited 3 ticks for the answer to take'])
  const next = client.stacks.act('move', { from: own(0), to: CURSOR })
  await settled()
  connection.answer(-3, [['cursor', 0, 10, 7]])
  await next
})

test('an action that cannot be made sends nothing', async () => {
  const { connection, client } = joined()
  await assert.rejects(client.stacks.act('move', { from: own(5), to: CURSOR }), /5 is empty|has nothing/)
  assert.deepEqual(connection.sent, [])
})

test('all that waits ends when the connection does', async () => {
  for (const [event, value, message] of [['kick', { message: 'bye' }, /Kicked: bye/], ['disconnect', { reason: 'full' }, /Disconnected: full/], ['close', undefined, /closed/], ['error', new Error('reset'), /reset/]] as const) {
    const { connection, client } = joined()
    const request = assert.rejects(client.stacks.act('move', { from: own(0), to: CURSOR }), message)
    await settled()
    connection.emit(event, value)
    await request
    await assert.rejects(client.stacks.act('move', { from: own(0), to: CURSOR }), message)
  }
})

test('predict does it at once, in one packet, and each one sees the one before it', () => {
  const { connection, client } = joined(), { inventory } = client.state
  const move = (from: Place, to: Place, count?: number) => () => new Draft(client.state).move(from, to, count)
  client.stacks.predict(move(own(0), CURSOR), () => new Draft(client.state), move(CURSOR, own(1), 4))
  assert.deepEqual(connection.names(), ['item_stack_request'])
  assert.deepEqual(connection.requests().map(r => [r.request_id, sourceOf(r.actions[0])]), [[-1, 7], [-3, -1]])
  // an empty slot is called by the request that has emptied it
  assert.deepEqual([inventory.at(own(0)), inventory.stackId(own(0)), inventory.at(CURSOR)?.count, inventory.stackId(own(5))], [undefined, -1, 6, 0])
  assert.deepEqual([own(0), own(1), own(2)].map(place => client.stacks.isOpen(place)), [true, true, false])
  connection.answer(-1, [['hotbar', 0, 0, 0], ['cursor', 0, 10, 7]])
  assert.deepEqual([inventory.stackId(own(0)), inventory.at(CURSOR)?.count, client.stacks.isOpen(own(0)), client.stacks.isOpen(CURSOR)], [0, 6, false, true])
  connection.answer(-3, [['cursor', 0, 6, 7], ['hotbar', 1, 4, 9]])
  assert.deepEqual([inventory.stackId(CURSOR), inventory.stackId(own(1)), client.stacks.isOpen(CURSOR)], [7, 9, false])
})

test('what the server refuses goes back, but for the slots that a later request has changed', () => {
  const { connection, client } = joined(), { inventory } = client.state
  client.stacks.predict(() => new Draft(client.state).move(own(0), own(1), 4))
  client.stacks.predict(() => new Draft(client.state).move(own(1), own(2)))
  connection.answer(-1, [], 49)
  assert.deepEqual([own(0), own(1), own(2)].map(place => inventory.at(place)?.count), [10, undefined, 4])
})

test('when one of several can not be made, those before it are sent', () => {
  const { connection, client } = joined()
  assert.throws(() => client.stacks.predict(() => new Draft(client.state).move(own(0), CURSOR), () => new Draft(client.state).move(own(5), CURSOR)), /5 is empty|has nothing/)
  assert.equal(connection.requests().length, 1)
  assert.throws(() => client.stacks.predict(() => new Draft(client.state).move(own(5), CURSOR)))
  assert.equal(connection.requests().length, 1)
})

test('before 1.20.50 each craft of the crafting table is also said in a crafting_event', () => {
  const uuid = 'e1465aa0-b8c2-c995-b8f5-910b5336a7a5', craft = (version: string, more: { uuid?: string } = { uuid }, window?: 'workbench', station = 'crafting_table') => {
    const made = recipe(1, station, ['planks'], [{ name: 'stick', count: 4 }], more), { client, connection } = playing(window, [[own(0), { name: 'planks', count: 3 }]], { version, recipes: [made], more: ['stick'] })
    client.pointer.craft(made, { all: true })
    const names = connection.names().filter(name => name === 'crafting_event' || name === 'item_stack_request')
    return { names, event: connection.sent.flatMap(({ name, params }) => name === 'crafting_event' ? [params] : [])[0] }
  }
  const { event, names } = craft('1.18.30'), [result] = event?.result ?? []
  assert.deepEqual([event?.recipe_type, event?.recipe_id, result && 'count' in result && result.count, names], ['inventory', uuid, 12, ['crafting_event', 'item_stack_request']])
  const { event: old } = craft('1.16.201', { uuid }, 'workbench')
  assert.deepEqual([old?.recipe_type, old?.result.map(item => 'auxiliary_value' in item && item.auxiliary_value)], ['crafting', [12]])
  for (const { names } of [craft('1.20.80'), craft('1.18.30', {}), craft('1.18.30', { uuid }, undefined, 'stonecutter')]) assert.ok(!names.includes('crafting_event'))
})

test('two requests for one slot that are both refused leave it as it was before the first', () => {
  const { client, connection, at } = playing('anvil', [[ANVIL.input, { name: 'stick', count: 2 }], [ANVIL.material, { name: 'stick', count: 3 }]])
  connection.accepts = false
  client.pointer.giveBack()
  assert.equal(at(own(0)), '5 stick')
  const ids = connection.requests().map(({ request_id: id }) => id)
  for (const id of ids) connection.answer(id, [], 'error')
  assert.deepEqual([ids.length, at(own(0)), at(ANVIL.input), at(ANVIL.material)], [2, undefined, '2 stick', '3 stick'])
})

test('a signal keeps a request from being sent, and not its answer from being taken', async () => {
  const { client, connection, sent, at } = playing('container', [[own(0), { name: 'stick', count: 5 }]]), stops = new AbortController(), screen = client.screen('container')
  connection.accepts = false
  const first = screen.move(own(0), own(1), 2, { signal: stops.signal }), second = assert.rejects(screen.move(own(0), own(2), 2, { signal: stops.signal }), { code: 'cancelled' })
  await settled()
  stops.abort()
  connection.answer(-1, [['hotbar', 0, 3, 100], ['hotbar', 1, 2, 101]])
  await Promise.all([first, second])
  assert.deepEqual([sent().length, at(own(0)), at(own(1))], [1, '3 stick', '2 stick'])
})

test('what the server says of a slot after its answer counts, also in the same tick', async () => {
  const { connection, client } = playing('furnace', [[own(0), { name: 'coal', count: 5 }]]), fuel: Place = { container: 'furnace_fuel', slot: 1 }
  connection.accepts = false
  const put = client.stacks.act('move', { from: own(0), to: fuel, count: 1 })
  await settled()
  const hears = (name: string, params: object) => { connection.emit('packet', { data: { name, params } }) }
  hears('item_stack_response', { responses: [{ status: 'ok', request_id: -1, containers: [{ slot_type: { container_id: 'furnace_fuel' }, slots: [{ slot: 1, count: 1, item_stack_id: 9, custom_name: '', durability_correction: 0 }] }] }] })
  hears('inventory_slot', { window_id: 5, slot: 1, item: EMPTY })
  client.step()
  await put
  assert.deepEqual([client.inventory.at(fuel), client.inventory.at(own(0))?.count], [undefined, 4])
})
