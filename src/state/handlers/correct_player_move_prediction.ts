import type { Handler } from './handler.ts'

export const correctPlayerMovePrediction: Handler<'correct_player_move_prediction'> = ({ player }, packet) => { player.position = packet.position }
