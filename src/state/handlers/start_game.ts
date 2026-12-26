import type { Handler } from './handler.ts'

const DIMENSIONS: Record<string, number> = { overworld: 0, nether: 1, end: 2 }

/** Who and where the player is, whether the runtime ids of blocks are hashes, and before 1.21.60 the items. */
export const startGame: Handler<'start_game'> = ({ globals, player, world }, packet) => {
  globals.items.start(packet)
  player.entityId = BigInt(packet.runtime_entity_id)
  player.gameMode = packet.player_gamemode
  if (packet.player_position) player.position = packet.player_position
  world.dimension = typeof packet.dimension === 'number' ? packet.dimension : DIMENSIONS[packet.dimension] ?? 0
}
