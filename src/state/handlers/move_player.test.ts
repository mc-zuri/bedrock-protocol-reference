import assert from 'node:assert/strict'
import { test } from 'node:test'
import { MoveMode } from '../../protocol/enums.ts'
import { POSITION, after } from '../../../test/support/receive.ts'

test('move_player handles teleport, normal, reset, rotation modes and tick catch-up', () => {
  const move = (runtime_id: number) => {
    const { position, teleported } = after('move_player', { runtime_id, position: POSITION }, { player: { entityId: 1n } }).player
    return [position.y, teleported]
  }
  assert.deepEqual([move(1), move(2)], [[2, true], [0, false]])

  // normal mode updates position, rotation, ground, tick, without setting teleported or clearing velocity
  const normal = after(
    'move_player',
    { runtime_id: 1, position: POSITION, pitch: 15, yaw: 90, on_ground: false, mode: MoveMode.Normal, tick: 42n },
    { player: { entityId: 1n, tick: 5n, velocity: { x: 1, y: 2, z: 3 } } }
  ).player
  assert.deepEqual([normal.position, normal.rotation, normal.onGround, normal.teleported, normal.tick, normal.velocity], [POSITION, { pitch: 15, yaw: 90 }, false, false, 42n, { x: 1, y: 2, z: 3 }])

  // the middle of the body goes along
  const { x, y, z } = POSITION
  assert.deepEqual(after('move_player', { runtime_id: 1, position: POSITION }, { player: { entityId: 1n, position: { x: x + 1, y, z }, middle: { x: x + 1, y: y - 1, z } } }).player.middle, { x, y: y - 1, z })

  // reset (respawn) mode updates position without setting teleported
  const reset = after(
    'move_player',
    { runtime_id: 1, position: POSITION, pitch: 0, yaw: 0, on_ground: true, mode: MoveMode.Reset },
    { player: { entityId: 1n } }
  ).player
  assert.deepEqual([reset.position, reset.teleported], [POSITION, false])

  // rotation (OnlyHeadRot) mode updates pitch only and leaves yaw & position untouched
  const rot = after(
    'move_player',
    { runtime_id: 1, position: { x: 99, y: 99, z: 99 }, pitch: 33, yaw: 123, mode: MoveMode.Rotation },
    { player: { entityId: 1n, position: POSITION, rotation: { pitch: 5, yaw: 45 } } }
  ).player
  assert.deepEqual([rot.position, rot.rotation, rot.teleported], [POSITION, { pitch: 33, yaw: 45 }, false])
  // rotation without pitch preserves rotation
  const rotNoPitch = after(
    'move_player',
    { runtime_id: 1, position: { x: 99, y: 99, z: 99 }, mode: MoveMode.Rotation },
    { player: { entityId: 1n, position: POSITION, rotation: { pitch: 5, yaw: 45 } } }
  ).player
  assert.deepEqual(rotNoPitch.rotation, { pitch: 5, yaw: 45 })

  // older tick from another player does not rewind local tick
  const older = after('move_player', { runtime_id: 2, position: POSITION, tick: 3n }, { player: { entityId: 1n, tick: 10n } }).player
  assert.equal(older.tick, 10n)

  // teleport into air zeroes velocity and syncs wasOnGround = false
  const airTeleport = after(
    'move_player',
    { runtime_id: 1, position: POSITION, on_ground: false, mode: MoveMode.Teleport },
    { player: { entityId: 1n, onGround: true, wasOnGround: true, velocity: { x: 2, y: -1, z: 0 } } }
  ).player
  assert.deepEqual([airTeleport.onGround, airTeleport.wasOnGround, airTeleport.teleported, airTeleport.velocity], [false, false, true, { x: 0, y: 0, z: 0 }])
})

test('a teleport is what the client remembers of its last tick', () => {
  const had = { position: { x: 9, y: 9, z: 9 }, velocity: { x: 0, y: -0.0784, z: 0 }, onGround: true }
  const { past } = after('move_player', { runtime_id: 1, position: POSITION, mode: MoveMode.Teleport }, { player: { entityId: 1n, tick: 10n, past: new Map([[8n, had], [9n, had]]) } }).player
  assert.deepEqual([past.get(9n), past.get(8n)], [{ position: POSITION, velocity: { x: 0, y: 0, z: 0 }, onGround: true }, had])
})

test('the camera goes on from where the server has turned the player', () => {
  const { input: { camera } } = after('move_player', { runtime_id: 1, position: POSITION, pitch: 15, yaw: 90 }, { player: { entityId: 1n } })
  assert.deepEqual([camera.pitch, camera.yaw, camera.deltaPitch, camera.deltaYaw], [15, 90, 0, 0])
  const reset = after('move_player', { runtime_id: 1, position: POSITION, pitch: 15, yaw: 90, mode: MoveMode.Reset }, { player: { entityId: 1n } })
  assert.deepEqual([reset.player.rotation.yaw, reset.input.camera.yaw], [90, 0], 'but not in another dimension')
})
