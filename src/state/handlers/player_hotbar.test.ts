import assert from 'node:assert/strict'
import { test } from 'node:test'
import { after } from '../../../test/support/receive.ts'

test('updates selected slot only when select_slot is true, window is inventory, and slot is in hotbar range', () => {
  assert.equal(after('player_hotbar', { selected_slot: 5, window_id: 'inventory', select_slot: true }).player.selected, 5)
  assert.equal(after('player_hotbar', { selected_slot: 3, window_id: 0, select_slot: true }).player.selected, 3)
  assert.equal(after('player_hotbar', { selected_slot: 5, window_id: 'offhand', select_slot: true }).player.selected, 0)
  assert.equal(after('player_hotbar', { selected_slot: 5, window_id: 'inventory', select_slot: false }).player.selected, 0)
})
