// The player itself.
import type { Digging } from '../protocol/codecs/digging.ts'
import type { HotbarSlot } from '../protocol/enums.ts'
import type { GameMode, Vec3 } from '../protocol/packets.ts'

export type { DigStage, Digging } from '../protocol/codecs/digging.ts'

/** Standing eye height above feet (vanilla Bedrock float): positions on the wire are eye coordinates. */
export const EYE_HEIGHT = 1.6200100183486938

export type MovementAuthority = 'client' | 'server' | 'server_with_rewind'

export interface ActiveEffect {
  amplifier: number
  duration: number
}

/** Server-restated local player actor flags from `set_entity_data`. */
export interface PlayerActorFlags {
  sneaking: boolean
  sprinting: boolean
  gliding: boolean
  swimming: boolean
  spinAttack: boolean
  crawling: boolean
}

export interface ReportedMove {
  readonly position: Vec3
  readonly pitch: number
  readonly yaw: number
  readonly onGround: boolean
}

export interface PlayerState {
  entityId: bigint
  /** The id that lasts, by which some packets name the player. */
  uniqueId: bigint
  /** Whether the server has sent `play_status` with `player_spawn`. */
  spawned: boolean
  gameMode: GameMode
  /** Of the eyes. */
  position: Vec3
  velocity: Vec3
  onGround: boolean
  /** Previous tick's onGround state (detects landing transitions for legacy <1.20.50 move_player). */
  wasOnGround: boolean
  /** Last position/rotation sent via move_player (client-authority movement only sends on change). */
  lastReported?: ReportedMove | undefined
  rotation: { pitch: number, yaw: number }
  movementAuthority: MovementAuthority
  /** The server has moved the player, and the next input says that the client has followed. */
  teleported: boolean
  /** The number of the next input. */
  tick: bigint
  /** The hotbar slot that is in the hand. */
  selected: HotbarSlot
  /** Current attribute values by name (e.g., `minecraft:movement`, `minecraft:health`). */
  attributes: Map<string, number>
  /** Active mob effects by effect id. */
  effects: Map<number, ActiveEffect>
  /** Active server movement effects by type (e.g., `GLIDE_BOOST`, `GEYSER_BOOST`) -> ticks (`-1` = infinite). */
  movementEffects: Map<string | number, number>
  /** Local player actor flags restated by the server in `set_entity_data`. */
  flags: PlayerActorFlags
  /** Local player bounding box height when restated by `set_entity_data`. */
  boundingBoxHeight?: number | undefined
  digging?: Digging | undefined
}

export const createPlayer = (known: Partial<PlayerState> = {}): PlayerState => ({
  entityId: 0n,
  uniqueId: 0n,
  spawned: false,
  gameMode: 'survival',
  position: { x: 0, y: 0, z: 0 },
  velocity: { x: 0, y: 0, z: 0 },
  onGround: true,
  wasOnGround: true,
  rotation: { pitch: 0, yaw: 0 },
  movementAuthority: 'server',
  teleported: false,
  tick: 0n,
  selected: 0,
  attributes: new Map(),
  effects: new Map(),
  movementEffects: new Map(),
  flags: { sneaking: false, sprinting: false, gliding: false, swimming: false, spinAttack: false, crawling: false },
  ...known
})
