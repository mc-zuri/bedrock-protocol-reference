import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { PacketsIn } from '../../protocol/packets.ts'
import { EMPTY, entityOf, stack, stateOf } from '../../../test/support/fake.ts'
import { after } from '../../../test/support/receive.ts'
import { mobEquipment } from './mob_equipment.ts'

test('updates local player selected slot when server equips a hotbar slot', () => {
  assert.equal(after('mob_equipment', { runtime_entity_id: 5n, window_id: 'inventory', selected_slot: 3 }, { player: { entityId: 5n } }).player.selected, 3)
  assert.equal(after('mob_equipment', { runtime_entity_id: 5n, windows_id: 0, selected_slot: 6 }, { player: { entityId: 5n } }).player.selected, 6)
  assert.equal(after('mob_equipment', { runtime_entity_id: 5n, window_id: 'offhand', selected_slot: 4 }, { player: { entityId: 5n } }).player.selected, 0)
  assert.equal(after('mob_equipment', { runtime_entity_id: 9n, window_id: 'inventory', selected_slot: 4 }, { player: { entityId: 5n } }).player.selected, 0)
})

test('what another entity holds in each hand', () => {
  const state = stateOf({ player: { entityId: 5n } }), zombie = entityOf('zombie', 90n), stick = { name: 'stick', count: 1, metadata: 0, stackId: 0 }
  state.entities.set(9n, zombie)
  const holds = (runtime_entity_id: bigint, window_id: string, item: object) => {
    mobEquipment(state, { runtime_entity_id, window_id, item, slot: 0, selected_slot: 3 } as unknown as PacketsIn['mob_equipment'])
    return zombie.equipment
  }
  assert.deepEqual([holds(9n, 'inventory', stack('stick', 1, 0)), holds(9n, 'offhand', stack('stick', 1, 0)), holds(9n, 'inventory', EMPTY), holds(8n, 'inventory', EMPTY)],
    [{ mainhand: stick }, { mainhand: stick, offhand: stick }, { offhand: stick }, { offhand: stick }])
  assert.equal(state.player.selected, 0)
})
