import assert from 'node:assert/strict'
import { test } from 'node:test'
import { selectSlot } from './mob_equipment.ts'
import { Inventory } from '../inventory.ts'
import { createState } from '../state.ts'
import { contextOf, ITEMS } from '../../test/fake.ts'

test('the slot, and what is in it', () => {
  const state = createState({ entityId: 5n, inventory: new Inventory([['inventory 4', { name: 'stick', count: 2, metadata: 0, stackId: 5 }]]) })
  const { runtime_entity_id: id, slot, selected_slot: selected, item } = selectSlot(state, contextOf('1.21.42'), 4)
  assert.deepEqual([id, slot, selected, item.network_id], [5n, 4, 4, ITEMS.stick])
  assert.equal(selectSlot(state, contextOf('1.21.42'), 3).item.network_id, 0)
})
