import type { Handler } from './handler.ts'

export const setPlayerGameType: Handler<'set_player_game_type'> = ({ player }, packet) => { player.gameMode = packet.gamemode }
