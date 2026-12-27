import type { Handler } from './handler.ts'

export const correctPlayerMovePrediction: Handler<'correct_player_move_prediction'> = ({ player }, packet) => {
  player.position = packet.position
  if (packet.delta) player.velocity = packet.delta
  if (packet.on_ground !== undefined) player.onGround = packet.on_ground
  if (packet.tick !== undefined && packet.tick > player.tick) player.tick = packet.tick
}
