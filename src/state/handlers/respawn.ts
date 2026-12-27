import type { Handler } from './handler.ts'

/** Server sends the respawn position (state 1 / `ready_to_spawn`): resets position, zeroes velocity and pitch, keeps yaw. */
export const respawn: Handler<'respawn'> = ({ player }, packet) => {
  if (packet.state !== 1 && String(packet.state) !== 'ready_to_spawn') return
  const position = packet.position ?? (packet.x !== undefined && packet.y !== undefined && packet.z !== undefined ? { x: packet.x, y: packet.y, z: packet.z } : undefined)
  if (!position) return
  if (player.dead) player.dead = 'placed'
  if (player.credits === 'seen') player.credits = 'placed'
  player.position = position
  player.velocity = { x: 0, y: 0, z: 0 }
  player.rotation = { pitch: 0, yaw: player.rotation.yaw }
  player.teleported = true
}
