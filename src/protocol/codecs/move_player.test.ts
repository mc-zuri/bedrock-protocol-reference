import assert from 'node:assert/strict'
import { test } from 'node:test'
import { MoveMode } from '../enums.ts'
import { movePlayer } from './move_player.ts'
import { stateOf } from '../../../test/support/fake.ts'

test('movePlayer encodes player state with tick 0n by default and supports overrides', () => {
  const state = stateOf({ player: { entityId: 7n, position: { x: 1, y: 2, z: 3 }, rotation: { pitch: 10, yaw: 20 }, onGround: false, tick: 99n } })
  assert.deepEqual(movePlayer(state), {
    runtime_id: 7,
    position: { x: 1, y: 2, z: 3 },
    pitch: 10,
    yaw: 20,
    head_yaw: 20,
    mode: 'normal',
    on_ground: false,
    ridden_runtime_id: 0,
    tick: 0n
  })
  assert.deepEqual(movePlayer(state, { position: { x: 4, y: 5, z: 6 }, pitch: 1, yaw: 2, headYaw: 3, mode: MoveMode.Rotation, onGround: true, riddenRuntimeId: 42, tick: 5n }), {
    runtime_id: 7,
    position: { x: 4, y: 5, z: 6 },
    pitch: 1,
    yaw: 2,
    head_yaw: 3,
    mode: 'rotation',
    on_ground: true,
    ridden_runtime_id: 42,
    tick: 5n
  })
})
