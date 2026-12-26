import type { Handler } from './handler.ts'

export const startGame: Handler<'start_game'> = (packet, state, { items }) => {
  state.entityId = BigInt(packet.runtime_entity_id)
  state.gameMode = packet.player_gamemode
  if (packet.player_position) state.position = packet.player_position
  if (packet.itemstates) items.register(packet.itemstates)
}
