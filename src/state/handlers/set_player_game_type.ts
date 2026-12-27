import type { Handler } from './handler.ts'
import type { GameMode } from '../../protocol/packets.ts'
import { abilitiesIn } from '../player.ts'
import type { ClientState } from '../state.ts'

/** 'fallback' is the mode of the world. */
export function setGameMode ({ player, globals }: ClientState, mode: GameMode): void {
  player.gameMode = mode === 'fallback' ? globals.gameMode : mode
  const { flying, ...abilities } = abilitiesIn(player.gameMode)
  // who flies in creative goes on when the server says creative again
  Object.assign(player.abilities, abilities, { flying: flying || (abilities.mayFly && player.abilities.flying) })
}

export const setPlayerGameType: Handler<'set_player_game_type'> = (state, packet) => { setGameMode(state, packet.gamemode) }
