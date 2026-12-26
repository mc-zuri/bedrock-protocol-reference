import type { Handler } from './handler.ts'

export const setPlayerGameType: Handler<'set_player_game_type'> = (packet, state) => { state.gameMode = packet.gamemode }
