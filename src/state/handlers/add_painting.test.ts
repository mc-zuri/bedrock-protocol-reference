import assert from 'node:assert/strict'
import { test } from 'node:test'
import { POSITION, after } from '../../../test/support/receive.ts'

test('a painting is as large as its picture, around its middle, and flat on the wall', () => {
  const boxOf = (title: string, direction: number) => {
    const painting = after('add_painting', { entity_id_self: 90n, runtime_entity_id: 9n, coordinates: POSITION, direction, title }).entities.get(9n)
    assert.deepEqual([painting?.type, painting?.uniqueId, painting?.position], ['minecraft:painting', 90n, POSITION])
    return painting?.box
  }
  assert.deepEqual(boxOf('Wanderer', 0), [-0.5, -1, -1 / 32, 0.5, 1, 1 / 32])
  assert.deepEqual(boxOf('Fighters', 1), [-1 / 32, -1, -2, 1 / 32, 1, 2])
  assert.deepEqual(boxOf('Kebab', 3), [-1 / 32, -0.5, -0.5, 1 / 32, 0.5, 0.5])
})
