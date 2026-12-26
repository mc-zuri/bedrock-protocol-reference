import assert from 'node:assert/strict'
import { test } from 'node:test'
import { settled, TimeoutError } from './clock.ts'
import { RequestError } from './stack-requests.ts'
import { CURSOR, own } from '../state/inventory.ts'
import { joined } from '../../test/support/fake.ts'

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
