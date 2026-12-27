import type { Handler } from './handler.ts'

/** Server sends the respawn position (state 1 = ready to spawn). */
export const respawn: Handler<'respawn'> = ({ player }, packet) => {
  if (packet.state !== 1) return
  const position = packet.position ?? (packet.x !== undefined && packet.y !== undefined && packet.z !== undefined ? { x: packet.x, y: packet.y, z: packet.z } : undefined)
  if (!position) return
  player.position = position
  player.velocity = { x: 0, y: 0, z: 0 }
  player.teleported = true
}
