import { owesSync } from '../player.ts'
import type { Handler } from './handler.ts'

/** The speed of who stands still: gravity pulls. */
const STILL = { across: 0.015, down: 0.08 }

/** Server movement prediction correction: updates tick, and updates player kinematics for player (not vehicle) predictions. */
export const correctPlayerMovePrediction: Handler<'correct_player_move_prediction'> = ({ player }, packet) => {
  if (packet.tick !== undefined && packet.tick > player.tick) player.tick = packet.tick
  if (packet.prediction_type === 'vehicle' || packet.prediction_type === 1) return
  player.position = packet.position
  if (packet.delta) player.velocity = packet.delta
  if (packet.delta && (Math.hypot(packet.delta.x, packet.delta.z) > STILL.across || Math.abs(packet.delta.y) > STILL.down)) owesSync(player)
  if (packet.on_ground !== undefined) player.onGround = packet.on_ground
}
