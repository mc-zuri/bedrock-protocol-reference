import type { Handler } from './handler.ts'

export const movePlayer: Handler<'move_player'> = ({ player }, packet) => {
  if (packet.tick !== undefined && BigInt(packet.tick) > player.tick) player.tick = BigInt(packet.tick)
  if (BigInt(packet.runtime_id) !== player.entityId) return
  player.position = packet.position
  if (packet.pitch !== undefined && packet.yaw !== undefined) player.rotation = { pitch: packet.pitch, yaw: packet.yaw }
  if (packet.on_ground !== undefined) player.onGround = packet.on_ground
  if (packet.mode !== 'normal') player.teleported = true
}
