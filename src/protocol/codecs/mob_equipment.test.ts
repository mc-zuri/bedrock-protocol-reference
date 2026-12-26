import assert from 'node:assert/strict'
import { test } from 'node:test'
import { selectSlot } from './mob_equipment.ts'
import { InventoryState } from '../../state/inventory.ts'
import { ITEMS, stateOf } from '../../../test/support/fake.ts'

test('the slot, and what is in it', () => {
  const state = stateOf({ player: { entityId: 5n }, inventory: new InventoryState([['inventory 4', { name: 'stick', count: 2, metadata: 0, stackId: 5 }]]) })
  const { runtime_entity_id: id, slot, selected_slot: selected, item } = selectSlot(state, 4)
  assert.deepEqual([id, slot, selected, item.network_id], [5n, 4, 4, ITEMS.stick])
  assert.equal(selectSlot(state, 3).item.network_id, 0)
})
