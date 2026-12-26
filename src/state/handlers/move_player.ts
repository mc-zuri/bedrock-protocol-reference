import type { Handler } from './handler.ts'

export const movePlayer: Handler<'move_player'> = ({ player }, packet) => {
  if (BigInt(packet.runtime_id) !== player.entityId) return
  player.position = packet.position
  player.teleported = true
}
