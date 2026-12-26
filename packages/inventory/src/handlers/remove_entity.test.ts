import assert from 'node:assert/strict'
import { test } from 'node:test'
import { after, POSITION } from '../../test/receive.ts'

test('by its unique id', () => {
  const left = (id: bigint) => after('remove_entity', { entity_id_self: id }, { entities: new Map([[9n, { type: 'minecraft:horse', uniqueId: 90n, position: POSITION }]]) }).entities.size
  assert.deepEqual([left(90n), left(9n)], [0, 1])
})
