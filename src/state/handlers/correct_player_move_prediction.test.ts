import assert from 'node:assert/strict'
import { test } from 'node:test'
import { POSITION, after } from '../../../test/support/receive.ts'

test('the player is where the server says', () => {
  const { position, teleported } = after('correct_player_move_prediction', { position: POSITION }).player
  assert.deepEqual([position, teleported], [POSITION, false])
})
