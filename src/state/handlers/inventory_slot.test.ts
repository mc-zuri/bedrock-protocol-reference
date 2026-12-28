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

test('the slots of a bundle come in one window: the container says which bundle', () => {
  const put = (container: object) => Object.keys(slotsOf(after('inventory_slot', { window_id: 125, slot: 1, container, item: stack('stick', 2, 9) }).inventory))
  assert.deepEqual([put({ container_id: 'dynamic', dynamic_container_id: 7 }), put({ container_id: 'dynamic' }), put({ container_id: 'anvil_input' })], [['bundle 7 1'], ['bundle 0 1'], []])
})

test('the slot of the window of a stonecutter is its input', () => {
  const { inventory } = after('inventory_slot', { window_id: 3, slot: 0, item: stack('stick', 2, 9) }, { window: { id: 3, type: 'stonecutter', data: {}, filled: false } })
  assert.deepEqual(slotsOf(inventory), { 'ui 3': '2 stick #9' })
})

test('what the server writes into a slot that the window does not have is a mismatch', () => {
  const wrong = (type: 'anvil' | 'container', window_id = 3, slot = 1) => after('inventory_slot', { window_id, slot, item: EMPTY }, { window: { id: 3, type, data: {}, filled: false } }).inventory.mismatch
  assert.deepEqual([wrong('anvil'), wrong('container'), wrong('anvil', 4), wrong('anvil', 3, 0)], [true, false, false, false])
})
