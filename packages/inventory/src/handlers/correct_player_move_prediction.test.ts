import assert from 'node:assert/strict'
import { test } from 'node:test'
import { after, POSITION } from '../../test/receive.ts'

test('the player is where the server says', () => {
  const { position, teleported } = after('correct_player_move_prediction', { position: POSITION })
  assert.deepEqual([position, teleported], [POSITION, false])
})
