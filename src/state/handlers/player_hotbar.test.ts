import assert from 'node:assert/strict'
import { test } from 'node:test'
import { after } from '../../../test/support/receive.ts'

test('updates selected slot only when select_slot is true and within hotbar range', () => {
  assert.equal(after('player_hotbar', { selected_slot: 5, window_id: 'inventory', select_slot: true }).player.selected, 5)
  assert.equal(after('player_hotbar', { selected_slot: 5, window_id: 'inventory', select_slot: false }).player.selected, 0)
})
