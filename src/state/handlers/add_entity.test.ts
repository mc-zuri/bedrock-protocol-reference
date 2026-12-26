import assert from 'node:assert/strict'
import { test } from 'node:test'
import { POSITION, after } from '../../../test/support/receive.ts'

test('the id and the position, under the names of all versions', () => {
  const entity = { type: 'minecraft:horse', uniqueId: 90n, position: POSITION }
  for (const params of [{ runtime_id: 9n, unique_id: 90n, position: POSITION }, { runtime_entity_id: 9n, entity_id_self: 90n, ...POSITION }]) {
    assert.deepEqual([...after('add_entity', { entity_type: 'minecraft:horse', ...params }).entities], [[9n, entity]])
  }
})

test('one without an id is left out, and one without a position is at 0', () => {
  assert.equal(after('add_entity', { runtime_id: 9n }).entities.size, 0)
  assert.equal(after('add_entity', { unique_id: 9n }).entities.size, 0)
  assert.deepEqual(after('add_entity', { runtime_id: 9n, unique_id: 90n }).entities.get(9n)?.position, { x: 0, y: 0, z: 0 })
})
