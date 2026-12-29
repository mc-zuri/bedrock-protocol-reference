import { toDimension } from '../../protocol/enums.ts'
import type { Vec3 } from '../../protocol/packets.ts'
import { face } from '../input.ts'
import type { MovementAuthority } from '../player.ts'
import { gameRulesChanged } from './game_rules_changed.ts'
import type { Handler } from './handler.ts'
import { setDifficulty } from './set_difficulty.ts'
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
  // 1.16.201 names the initial spawn position `spawn` rather than `player_position`.
  const position = packet.player_position ?? (packet as { spawn?: Vec3 }).spawn
  if (position) player.position = position
  if (packet.rotation) face(state, { pitch: packet.rotation.x, yaw: packet.rotation.z })
  if (typeof packet.movement_authority === 'string' && AUTHORITIES.has(packet.movement_authority)) {
    player.movementAuthority = packet.movement_authority as MovementAuthority
  }
  setDifficulty(state, packet)
  state.environment.rain = packet.rain_level ?? 0
  state.environment.thunder = packet.lightning_level ?? 0
  gameRulesChanged(state, { rules: packet.gamerules ?? [] })
  world.dimension = toDimension(packet.dimension)
}
