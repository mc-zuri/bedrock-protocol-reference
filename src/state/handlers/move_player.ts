import { MoveMode } from '../../protocol/enums.ts'
import { face } from '../input.ts'
import { EYE_HEIGHT, forgetHistory } from '../player.ts'
import type { Handler } from './handler.ts'

/** Blocks from which the client doesn't go back to before a teleport. */
const FAR = 16

/**
 * MovePlayer (0x13): mirrors native Player::move / HandleMovePlayer mode semantics.
 * - `rotation` (mode 3): updates pitch only (yaw unchanged) and does not change position.
 * - `normal` / `reset`: updates position, rotation, and onGround without setting teleported or clearing velocity.
 * - `teleport` (mode 2): updates position/rotation/onGround, zeroes velocity, and marks `teleported` for the next input.
 */
export const movePlayer: Handler<'move_player'> = (state, packet) => {
  const { player, entities } = state
  if (packet.tick !== undefined && BigInt(packet.tick) > player.tick) player.tick = BigInt(packet.tick)
  if (BigInt(packet.runtime_id) !== player.entityId) {
    const other = entities.get(BigInt(packet.runtime_id)), { position: { x, y, z }, pitch, yaw, head_yaw: headYaw, on_ground: onGround } = packet
    if (!other) return
    const turns = packet.mode === MoveMode.Rotation
    other.rotation = { pitch, yaw: turns ? other.rotation.yaw : yaw, headYaw }
    other.onGround = onGround
    if (!turns) other.position = { x, y: y - EYE_HEIGHT, z }
    return
  }
  const mode = packet.mode ?? MoveMode.Teleport
  if (packet.on_ground !== undefined) player.onGround = packet.on_ground
  if (mode === MoveMode.Rotation) {
    if (packet.pitch !== undefined) player.rotation = { pitch: packet.pitch, yaw: player.rotation.yaw }
    return
  }
  if (packet.pitch !== undefined && packet.yaw !== undefined) {
    const rotation = { pitch: packet.pitch, yaw: packet.yaw }
    // after a change of the dimension (`reset`) the client looks where it did
    if (mode === MoveMode.Teleport) face(state, rotation)
    else player.rotation = rotation
  }
  const { x, y, z } = player.position, far = Math.hypot(packet.position.x - x, packet.position.y - y, packet.position.z - z) >= FAR
  if (mode === MoveMode.Reset || (mode === MoveMode.Teleport && far && !player.riding)) forgetHistory(player)
  const { middle } = player, to = packet.position
  player.middle = { x: middle.x + to.x - x, y: middle.y + to.y - y, z: middle.z + to.z - z }
  player.position = to
  if (player.travel) Object.assign(player.travel, { moved: true, placed: true, loaded: undefined })
  if (mode === MoveMode.Teleport) {
    player.velocity = { x: 0, y: 0, z: 0 }
    player.teleported = true
    if (packet.on_ground !== undefined) player.wasOnGround = packet.on_ground
    // it is what the client remembers of its last tick, too
    const last = player.past.get(player.tick - 1n)
    if (last) player.past.set(player.tick - 1n, { ...last, position: to, velocity: player.velocity })
  }
}
