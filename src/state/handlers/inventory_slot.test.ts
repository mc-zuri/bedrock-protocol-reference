import assert from 'node:assert/strict'
import { test } from 'node:test'
import { EMPTY, stack } from '../../../test/support/fake.ts'
import { after, slotsOf, withDiamond } from '../../../test/support/receive.ts'

test('sets and empties a slot, and is ignored for a screen that is not open', () => {
  const set = (window_id: string | number, slot: number, item: object) => slotsOf(after('inventory_slot', { window_id, slot, item }, withDiamond()).inventory)
  assert.deepEqual(set('inventory', 0, stack('stick', 2, 9)), { 'inventory 3': '1 diamond #4', 'inventory 0': '2 stick #9' })
  assert.deepEqual(set('inventory', 3, EMPTY), {})
  assert.deepEqual(set(9, 3, EMPTY), { 'inventory 3': '1 diamond #4' })
})
