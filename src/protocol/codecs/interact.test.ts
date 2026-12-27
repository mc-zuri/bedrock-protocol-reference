import assert from 'node:assert/strict'
import { test } from 'node:test'
import { leaveVehicle, lookAtEntity, lookAway, openInventory } from './interact.ts'
import { stateOf } from '../../../test/support/fake.ts'

test('the player opens its own inventory, and points at an entity', () => {
  const { action_id: open, target_entity_id: self } = openInventory(stateOf({ player: { entityId: 5n } }))
  const { action_id: look, target_entity_id: other, has_position: there } = lookAtEntity(9n)
  assert.deepEqual([[open, self], [look, other, there]], [['open_inventory', 5n], ['mouse_over_entity', 9n, true]])
  assert.deepEqual([lookAway().target_entity_id, lookAway().has_position], [0n, false])
  const { action_id: leave, target_entity_id: vehicle, position } = leaveVehicle(9n, { x: 1, y: 2, z: 3 })
  assert.deepEqual([leave, vehicle, position], ['leave_vehicle', 9n, { x: 1, y: 2, z: 3 }])
})
