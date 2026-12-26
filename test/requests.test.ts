// The order of requests and the ids in them, against a connection that answers like a server.
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { test } from 'node:test'
import { InventoryClient, RequestError } from '../src/client.ts'
import { CURSOR, own } from '../src/inventory.ts'

class FakeConnection extends EventEmitter {
  readonly sent: any[] = []
  queue (name: string, params: any): void { if (name === 'item_stack_request') this.sent.push(params.requests[0]) }
  close (): void {}
  receive (name: string, params: any): void { this.emit('packet', { data: { name, params } }) }

  answer (id: number, slots: Array<[container: string, slot: number, count: number, stackId: number]>): void {
    this.receive('item_stack_response', {
      responses: [{
        status: 'ok',
        request_id: id,
        containers: slots.map(([name, slot, count, stackId]) => ({ slot_type: { container_id: name }, slots: [{ slot, count, item_stack_id: stackId, custom_name: '', durability_correction: 0 }] }))
      }]
    })
  }
}

function setup () {
  const connection = new FakeConnection()
  const client = new InventoryClient(connection, '1.21.42')
  connection.receive('start_game', { runtime_entity_id: 1n, player_gamemode: 'survival', itemstates: [{ name: 'minecraft:stick', runtime_id: 320 }] })
  connection.receive('inventory_content', { window_id: 'inventory', input: [{ network_id: 320, count: 10, metadata: 0, stack_id: 7, extra: {} }] })
  return { connection, client }
}
const turn = () => new Promise(resolve => setImmediate(resolve))

test('a request waits for the answer to the one before it, and uses its stack ids', async () => {
  const { connection, client } = setup()
  const first = client.move(own(0), CURSOR, 4)
  const second = client.move(CURSOR, own(1))
  await turn()
  assert.deepEqual(connection.sent.map(r => r.request_id), [-1])
  assert.equal(connection.sent[0].actions[0].source.stack_id, 7)
  connection.answer(-1, [['hotbar', 0, 6, 7], ['cursor', 0, 4, 9]])
  await first
  await turn()
  assert.deepEqual(connection.sent.map(r => r.request_id), [-1, -3])
  assert.equal(connection.sent[1].actions[0].source.stack_id, 9)
  connection.answer(-3, [['cursor', 0, 0, 0], ['hotbar', 1, 4, 9]])
  await second
  assert.equal(client.inventory.at(CURSOR), undefined)
  assert.deepEqual([client.inventory.at(own(0))!.count, client.inventory.at(own(1))!.count], [6, 4])
})

test('within a request, a slot it has changed has the id of the request', async () => {
  const { connection, client } = setup()
  const request = client.request(draft => draft.move(own(0), own(1), 2).move(own(0), own(2), 2))
  await turn()
  const [a, b] = connection.sent[0].actions
  assert.deepEqual([a.source.stack_id, a.destination.stack_id, b.source.stack_id, b.destination.stack_id], [7, 0, -1, 0])
  connection.answer(-1, [])
  await request
})

test('a refused request changes nothing, and the next one is sent', async () => {
  const { connection, client } = setup()
  const refused = assert.rejects(client.move(own(0), CURSOR), (error: RequestError) => error.status === 49 && /FailedToValidateSrcSlot/.test(error.message))
  await turn()
  connection.receive('item_stack_response', { responses: [{ status: 49, request_id: -1 }] })
  await refused
  assert.equal(client.inventory.at(own(0))!.count, 10)
  const next = client.move(own(0), CURSOR)
  await turn()
  assert.equal(connection.sent[1].request_id, -3)
  connection.answer(-3, [['cursor', 0, 10, 7]])
  await next
})
