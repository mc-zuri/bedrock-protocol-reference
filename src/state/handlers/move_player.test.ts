import assert from 'node:assert/strict'
import { test } from 'node:test'
import { POSITION, after } from '../../../test/support/receive.ts'

test('a teleport of this player only; updates rotation, ground, tick catch-up, and ignores normal mode for teleported', () => {
  const move = (runtime_id: number) => {
    const { position, teleported } = after('move_player', { runtime_id, position: POSITION }, { player: { entityId: 1n } }).player
    return [position.y, teleported]
  }
  assert.deepEqual([move(1), move(2)], [[2, true], [0, false]])

  const normal = after('move_player', { runtime_id: 1, position: POSITION, pitch: 15, yaw: 90, on_ground: false, mode: 'normal', tick: 42n }, { player: { entityId: 1n, tick: 5n } }).player
  assert.deepEqual([normal.rotation, normal.onGround, normal.teleported, normal.tick], [{ pitch: 15, yaw: 90 }, false, false, 42n])

  const older = after('move_player', { runtime_id: 2, position: POSITION, tick: 3n }, { player: { entityId: 1n, tick: 10n } }).player
  assert.equal(older.tick, 10n)
})
