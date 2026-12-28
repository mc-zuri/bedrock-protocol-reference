import { agreesWithPast, owesSync } from '../player.ts'
import type { Handler } from './handler.ts'

/** Server movement prediction correction: updates tick, and updates player kinematics for player (not vehicle) predictions. */
export const correctPlayerMovePrediction: Handler<'correct_player_move_prediction'> = ({ player }, packet) => {
  if (packet.tick !== undefined && packet.tick > player.tick) player.tick = packet.tick
  if (packet.prediction_type === 'vehicle' || packet.prediction_type === 1) return
  if (agreesWithPast(player, packet)) return
  player.position = packet.position
  if (packet.delta) player.velocity = packet.delta
  // on the way to another dimension nothing is predicted
  if (!player.travel) owesSync(player, packet.tick)
  if (packet.on_ground !== undefined) player.onGround = packet.on_ground
}
