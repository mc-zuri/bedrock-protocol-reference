import assert from 'node:assert/strict'
import { test } from 'node:test'
import { after } from '../../../test/support/receive.ts'

test('updates local player selected slot when server equips a hotbar slot', () => {
  assert.equal(after('mob_equipment', { runtime_entity_id: 5n, window_id: 'inventory', selected_slot: 3 }, { player: { entityId: 5n } }).player.selected, 3)
  assert.equal(after('mob_equipment', { runtime_entity_id: 5n, windows_id: 0, selected_slot: 6 }, { player: { entityId: 5n } }).player.selected, 6)
  assert.equal(after('mob_equipment', { runtime_entity_id: 5n, window_id: 'offhand', selected_slot: 4 }, { player: { entityId: 5n } }).player.selected, 0)
  assert.equal(after('mob_equipment', { runtime_entity_id: 9n, window_id: 'inventory', selected_slot: 4 }, { player: { entityId: 5n } }).player.selected, 0)
})
