import assert from 'node:assert/strict'
import { test } from 'node:test'
import { lookAtEntity, openInventory } from './interact.ts'
import { stateOf } from '../../../test/support/fake.ts'

test('the player opens its own inventory, and points at an entity', () => {
  const { action_id: open, target_entity_id: self } = openInventory(stateOf({ player: { entityId: 5n } }))
  const { action_id: look, target_entity_id: other, has_position: there } = lookAtEntity(9n)
  assert.deepEqual([[open, self], [look, other, there]], [['open_inventory', 5n], ['mouse_over_entity', 9n, true]])
})
