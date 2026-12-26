import type { Handler } from './handler.ts'

export const correctPlayerMovePrediction: Handler<'correct_player_move_prediction'> = (packet, state) => { state.position = packet.position }
