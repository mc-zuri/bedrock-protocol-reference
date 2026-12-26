import type { Handler } from './handler.ts'
import type { GameMode } from '../../protocol/packets.ts'
import type { ClientState } from '../state.ts'

/** 'fallback' is the mode of the world. */
export function setGameMode ({ player, globals }: ClientState, mode: GameMode): void { player.gameMode = mode === 'fallback' ? globals.gameMode : mode }

export const setPlayerGameType: Handler<'set_player_game_type'> = (state, packet) => { setGameMode(state, packet.gamemode) }
