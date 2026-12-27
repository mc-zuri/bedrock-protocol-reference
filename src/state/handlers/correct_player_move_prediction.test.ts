import assert from 'node:assert/strict'
import { test } from 'node:test'
import { POSITION, after } from '../../../test/support/receive.ts'

test('the player is where the server says, updating velocity, ground state, and tick', () => {
  const { position, velocity, onGround, tick, teleported } = after('correct_player_move_prediction', { position: POSITION, delta: { x: 0.1, y: -0.2, z: 0.3 }, on_ground: false, tick: 12n }, { player: { tick: 5n } }).player
  assert.deepEqual([position, velocity, onGround, tick, teleported], [POSITION, { x: 0.1, y: -0.2, z: 0.3 }, false, 12n, false])
  // does not rewind tick backwards when server tick is behind
  const behind = after('correct_player_move_prediction', { position: POSITION, tick: 2n }, { player: { tick: 10n } }).player
  assert.equal(behind.tick, 10n)
})
