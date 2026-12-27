import assert from 'node:assert/strict'
import { test } from 'node:test'
import { movePlayer } from './move_player.ts'

test('builds a normal move_player packet from player position and rotation', () => {
  const packet = movePlayer({ player: { entityId: 5n, position: { x: 1, y: 2, z: 3 }, rotation: { pitch: 10, yaw: 90 }, tick: 4n } }, false)
  assert.deepEqual([packet.runtime_id, packet.mode, packet.on_ground, packet.head_yaw, packet.tick], [5, 'normal', false, 90, 4n])
  assert.equal(movePlayer({ player: { entityId: 5n, position: { x: 0, y: 0, z: 0 }, rotation: { pitch: 0, yaw: 0 }, tick: 0n } }).on_ground, true)
})
