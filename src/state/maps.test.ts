import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { PacketsIn, Tag } from '../protocol/packets.ts'
import { root } from '../protocol/nbt.ts'
import { joined } from '../../test/support/fake.ts'

test('the client asks once for a map that it first hears of by its picture, or has among its items', async () => {
  const { connection, clock, client } = joined('1.26.70', {}, ['filled_map', 'stick'])
  connection.emit('spawn')
  await clock.tick()
  const asked = async () => { await clock.tick(); return connection.sent.splice(0).flatMap(p => p.name === 'map_info_request' ? [p.params.map_id] : []) }
  const hears = (id: bigint | undefined, more: object = {}) => { connection.receive('clientbound_map_item_data', { map_id: id, ...more } as PacketsIn['clientbound_map_item_data']) }
  const has = (...ids: Array<bigint | [number, number]>) => { client.state.inventory.apply(ids.map((value, i) => [`inventory ${i}`, { name: 'filled_map', count: 1, metadata: 0, stackId: i + 1, nbt: root({ map_uuid: { type: 'long', value } as Tag }) }])) }
  hears(1n)
  hears(2n, { pixels: [0] })
  hears(3n, { texture: { pixels: [0] } })
  hears(1n, { pixels: [0] })
  hears(undefined, { pixels: [0] })
  assert.deepEqual([await asked(), await asked()], [[2n, 3n], []])
  has(1n, 2n, [-2, 21])
  client.state.inventory.apply([['inventory 5', { name: 'filled_map', count: 1, metadata: 0, stackId: 9 }], ['inventory 6', { name: 'stick', count: 1, metadata: 0, stackId: 10 }]])
  assert.deepEqual([await asked(), await asked()], [[-8589934571n], []])
})
