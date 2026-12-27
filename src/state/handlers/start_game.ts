import { toDimension } from '../../protocol/enums.ts'
import type { MovementAuthority } from '../player.ts'
import type { Handler } from './handler.ts'
import { setGameMode } from './set_player_game_type.ts'

const AUTHORITIES: ReadonlySet<string> = new Set(['client', 'server', 'server_with_rewind'])

/** Who and where the player is, whether the runtime ids of blocks are hashes, and before 1.21.60 the items. */
export const startGame: Handler<'start_game'> = (state, packet) => {
  const { globals, player, world } = state
  globals.items.start(packet)
  globals.serverBreaks = packet.server_authoritative_block_breaking ?? false
  player.entityId = BigInt(packet.runtime_entity_id)
  player.uniqueId = BigInt(packet.entity_id)
  globals.gameMode = packet.world_gamemode
  setGameMode(state, packet.player_gamemode)
  if (packet.player_position) player.position = packet.player_position
  if (packet.rotation) player.rotation = { pitch: packet.rotation.x, yaw: packet.rotation.z }
  if (typeof packet.movement_authority === 'string' && AUTHORITIES.has(packet.movement_authority)) {
    player.movementAuthority = packet.movement_authority as MovementAuthority
  }
  world.dimension = toDimension(packet.dimension)
}
