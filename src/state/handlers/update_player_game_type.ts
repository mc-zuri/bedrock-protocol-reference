import type { Handler } from './handler.ts'
import { setGameMode } from './set_player_game_type.ts'

/** Another mode for one of the players: this is what a command sends. */
export const updatePlayerGameType: Handler<'update_player_game_type'> = (state, { player_unique_id: id, gamemode }) => {
  if (BigInt(id) === state.player.uniqueId) setGameMode(state, gamemode)
}
