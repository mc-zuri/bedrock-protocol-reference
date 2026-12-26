import assert from 'node:assert/strict'
import { test } from 'node:test'
import { EMPTY, stack } from '../../../test/support/fake.ts'
import { after, slotsOf, withDiamond } from '../../../test/support/receive.ts'

const action = { source_type: 'container', inventory_id: 'inventory', slot: 0, old_item: EMPTY, new_item: stack('stick', 2, 9) }
const pickUp = (transaction: object) => slotsOf(after('inventory_transaction', { transaction }, withDiamond()).inventory)
const BEFORE = { 'inventory 3': '1 diamond #4' }

test('what is picked up, in the form of each version', () => {
  for (const transaction of [{ actions: [action] }, { actions: { network_ids: false, actions: [action] } }, { inventory_actions: [action] }]) {
    assert.deepEqual(pickUp(transaction), { ...BEFORE, 'inventory 0': '2 stick #9' })
  }
  assert.deepEqual(pickUp({ actions: [{ ...action, new_item: stack('stick', 2, 0), new_item_stack_id: 12 }] }), { ...BEFORE, 'inventory 0': '2 stick #12' })
})

test('a slot that is emptied', () => {
  assert.deepEqual(pickUp({ actions: [{ ...action, slot: 3, new_item: EMPTY }] }), {})
})

test('what is not about a slot, or has no stack id, changes nothing', () => {
  for (const other of [{ source_type: 'world_interaction' }, { inventory_id: 77 }, { slot: undefined }, { new_item: stack('stick', 2, 0) }]) assert.deepEqual(pickUp({ actions: [{ ...action, ...other }] }), BEFORE)
  assert.deepEqual(pickUp({}), BEFORE)
})
