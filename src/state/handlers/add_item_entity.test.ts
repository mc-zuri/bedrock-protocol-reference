import assert from 'node:assert/strict'
import { test } from 'node:test'
import { entityOf, stack } from '../../../test/support/fake.ts'
import { POSITION, after } from '../../../test/support/receive.ts'

test('an item that lies in the world, under the names of all versions', () => {
  const same = { entity_id_self: 90n, runtime_entity_id: 9n, item: stack('stick', 3, 0), metadata: [{ key: 'boundingbox_width', type: 'float', value: 0.25 }], is_from_fishing: false }
  const entity = entityOf('item', 90n, {
    position: POSITION, start: POSITION, velocity: { x: 4, y: 5, z: 6 }, metadata: new Map([['boundingbox_width', 0.25]]), since: 0n,
    item: { name: 'stick', count: 3, metadata: 0, stackId: 0 }
  })
  for (const params of [{ position: POSITION, velocity: { x: 4, y: 5, z: 6 } }, { ...POSITION, speed_x: 4, speed_y: 5, speed_z: 6 }]) {
    assert.deepEqual([...after('add_item_entity', { ...same, ...params }).entities], [[9n, entity]])
  }
})

test('one that the packet says nothing of is at 0, without an item', () => {
  const { position, velocity, item } = after('add_item_entity', { entity_id_self: 90n, runtime_entity_id: 9n, item: { network_id: 0 }, metadata: [] }).entities.get(9n)!
  assert.deepEqual([position, velocity, item], [{ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }, undefined])
})
