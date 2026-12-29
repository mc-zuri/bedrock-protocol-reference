// The player itself.
import type { Digging } from '../protocol/codecs/digging.ts'
import type { HotbarSlot } from '../protocol/enums.ts'
import type { OwnMovement } from '../protocol/codecs/client_movement_prediction_sync.ts'
import type { GameMode, PacketsIn, PacketsOut, Vec3 } from '../protocol/packets.ts'
import type { ItemUse } from './using.ts'

export type { DigStage, Digging } from '../protocol/codecs/digging.ts'

/** Standing eye height above feet (vanilla Bedrock float): positions on the wire are eye coordinates. */
export const EYE_HEIGHT = 1.6200100183486938

/** Where the player stands: the positions of other entities are those of their feet too. */
export const feetOf = ({ position: { x, y, z } }: Pick<PlayerState, 'position'>): Vec3 => ({ x, y: y - EYE_HEIGHT, z })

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

/** What the player may do besides walking: the game mode says it, and then the server in `update_abilities`. */
export interface Abilities {
  /** The player flies now: the client changes it itself, and does not wait for the server. */
  flying: boolean
  mayFly: boolean
  noClip: boolean
  instantBuild: boolean
  /** Undefined: the version's own. */
  flySpeed?: number | undefined
  verticalFlySpeed?: number | undefined
}

/** Of each game mode. */
export function abilitiesIn (mode: GameMode): Pick<Abilities, 'flying' | 'mayFly' | 'noClip' | 'instantBuild'> {
  const spectator = mode === 'spectator', creative = mode === 'creative' || mode === 'creative_spectator'
  return { flying: spectator, mayFly: spectator || creative, noClip: spectator, instantBuild: creative }
}

/** What the player sits in. */
export interface Riding {
  /** The runtime id. */
  entityId: bigint
  /** The player steers it, or could. */
  driver: boolean
  angularVelocity: number
}

/** What the player steers where that is the client's own, before 1.20.60. */
export interface Steered {
  /** The runtime id. */
  entityId: bigint
  position: Vec3
  velocity: Vec3
  pitch: number
  yaw: number
  /** Where it was before the tick. */
  before: Vec3
  onGround: boolean
  /** A boat that stood on a block, and not in water, when the player got on. */
  stood?: boolean | undefined
  /** A horse has come to the ground in this tick. */
  lands?: boolean | undefined
  /** How long the paddles of a boat have rowed. */
  paddles?: { right: number, left: number } | undefined
  /** The rider has let go the jump in this tick: how far a horse will leap, in percent. */
  leap?: number | undefined
}

/** The way into another dimension: the player stands still until it ends. */
export interface Travel {
  /** The loading screen that the client shows, when the server has named one. */
  readonly screen?: number | undefined
  /** The server has said that it is done. */
  arrived: boolean
  /** The server has put the player at another place there, since the last input. */
  moved?: boolean
  /** The server has done so at any time. */
  placed?: boolean
  /** Since when the client has the blocks where the player stands. */
  loaded?: bigint
  /** What the client has said. */
  stage: 'new' | 'loading' | 'acknowledged'
}

export interface PlayerState {
  entityId: bigint
  /** The id that lasts, by which some packets name the player. */
  uniqueId: bigint
  /** The bosses whose bars the server has shown or hidden, until the client has answered. */
  bosses: Array<{ id: bigint, title: string, shown: boolean }>
  /** Whether the server has sent `play_status` with `player_spawn`. */
  spawned: boolean
  gameMode: GameMode
  abilities: Abilities
  /** Of the eyes. */
  position: Vec3
  velocity: Vec3
  onGround: boolean
  /** How far it has fallen, in blocks, unless something has slowed it down. */
  fallen: number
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
  /** What `set_entity_data` has said of the player. */
  metadata: Map<string, unknown>
  /** Local player actor flags restated by the server in `set_entity_data`. */
  flags: PlayerActorFlags
  /** Local player bounding box height when restated by `set_entity_data`. */
  boundingBoxHeight?: number | undefined
  /** In its last tick the client moved what the player steers, and not the player. */
  steers?: boolean | undefined
  /** The client owes the server a client_movement_prediction_sync: after so many counts, from the tick after `since`. */
  sync?: { readonly left: number, readonly since: bigint, readonly goesBack: bigint, readonly asked: bigint } | undefined
  /** What that packet says, as of the end of the last tick. */
  predicts?: PacketsOut['client_movement_prediction_sync'] | undefined
  own?: OwnMovement | undefined
  /** Where the player was after each of the last ticks. */
  past: Map<bigint, Pick<PlayerState, 'position' | 'velocity' | 'onGround'>>
  /** The oldest tick the client can go back to: a far teleport makes it forget the ones before. */
  historyFrom: bigint
  /** Whether the last input had a key to move. */
  moves: boolean
  travel?: Travel | undefined
  /** The player is dead, has asked for the respawn, or the server has put it at its place. No input is sent then. */
  dead?: 'dead' | 'asked' | 'placed' | undefined
  /** The tick in which the body of who is dead disappears, if the server does not say so before. */
  vanishes?: bigint | undefined
  /** The credits, from when they are shown until the server has a place for the player. */
  credits?: 'shown' | 'seen' | 'placed' | undefined
  digging?: Digging | undefined
  using?: ItemUse | undefined
  /** A use that was over before the input that it starts with: that still says so. */
  tapped?: ItemUse | undefined
  /** The player has used a rocket in the air since the last input. */
  rocket: boolean
  /** The level of Riptide on the trident that the player has let go since the last input, 0 without one. */
  riptide: number
  /** The arm has swung at nothing in this tick. */
  missed: boolean
  /** The head of the bed that the player lies in. */
  bed?: Vec3 | undefined
  /** It has lain down, and the server has not said since that it is awake. */
  asleep: boolean
  /** How many times it has lain down. */
  sleeps: number
  /** What the client has not said yet of lying down and getting up. */
  sleepSays: Array<'start_sleeping' | 'stop_sleeping'>
  /** The player has got up since the last input. */
  gotUp: boolean
  /** The middle of the body, where most of its sounds are. */
  middle: Vec3
  /** The cell of the block on which it has last landed. */
  landedOn?: Vec3 | undefined
  /** What the player has moved in the last tick, with the push of the water, when that has brought it into water. */
  enters?: Vec3 | undefined
  /** How far the eyes that see are under those that the server hears of: who swims or sneaks looks from lower. */
  sunk: number
  /** The body touched water in the last tick. */
  inWater: boolean
  /** What the server has set in `adventure_settings`, until 1.19.0. */
  settings?: PacketsIn['adventure_settings'] | undefined
  riding?: Riding | undefined
  steered?: Steered | undefined
  /** The same of a boat that is not the client's own, on 1.20.60: it only tells how that rows. */
  paddles?: Steered['paddles']
  /** Where the player sits in a vehicle, from its position. */
  seat?: Vec3 | undefined
  /** The player has got on or off since the last input. */
  rideChanged: boolean
  /** What the server did to the camera since the last input: it took it (true), or gave it back. */
  cameraTurns: boolean[]
  /** The player has got off by itself, which the server does not know yet. */
  left?: { entityId: bigint, position: Vec3 } | undefined
}

export const createPlayer = (known: Partial<PlayerState> = {}): PlayerState => ({
  entityId: 0n,
  uniqueId: 0n,
  bosses: [],
  spawned: false,
  gameMode: 'survival',
  abilities: abilitiesIn('survival'),
  position: { x: 0, y: 0, z: 0 },
  velocity: { x: 0, y: 0, z: 0 },
  onGround: true,
  middle: { x: 0, y: 0, z: 0 },
  fallen: 0,
  wasOnGround: true,
  metadata: new Map(),
  moves: false,
  rotation: { pitch: 0, yaw: 0 },
  movementAuthority: 'server',
  teleported: false,
  rideChanged: false,
  cameraTurns: [],
  rocket: false,
  riptide: 0,
  missed: false,
  asleep: false,
  sleeps: 0,
  sleepSays: [],
  gotUp: false,
  sunk: 0,
  inWater: false,
  tick: 0n,
  selected: 0,
  attributes: new Map(),
  past: new Map(),
  historyFrom: 0n,
  effects: new Map(),
  movementEffects: new Map(),
  flags: { sneaking: false, sprinting: false, gliding: false, swimming: false, spinAttack: false, crawling: false },
  ...known
})

/**
 * The server has changed how the player moved in a tick. The client goes back to it, if it still knows it, and says
 * what it goes by 10 counts later, unless it already will.
 */
export function owesSync (player: PlayerState, tick: bigint | number | undefined): void {
  if (!tick || tick < player.historyFrom) return
  // what is said of the newest tick waits for the next one
  const { tick: since } = player, goesBack = BigInt(tick) + 1n >= since ? since + 1n : since
  player.sync = player.sync ? { ...player.sync, asked: since } : { left: 10, since, goesBack, asked: since }
}

/** The ticks that the client can go back over. */
const REMEMBERED = 16n
/** The square of how far two points, or two speeds, are still the same. */
const SAME = 1e-5

/** Keeps where the player is after its tick. */
export function remember (player: PlayerState): void {
  const { past, tick, position, velocity, onGround } = player
  past.set(tick, { position, velocity, onGround })
  past.delete(tick - REMEMBERED)
}

/** Whether a correction says what the client had after that tick: then there is nothing to correct. */
export function agreesWithPast ({ past }: PlayerState, { tick, position, delta, on_ground: onGround }: { tick?: bigint | number, position: Vec3, delta?: Vec3, on_ground?: boolean }): boolean {
  const then = tick === undefined ? undefined : past.get(BigInt(tick)), far = (a: Vec3, b: Vec3) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2 + (a.z - b.z) ** 2
  return then !== undefined && delta !== undefined && then.onGround === onGround && far(then.position, position) <= SAME && far(then.velocity, delta) <= SAME
}

/** The client forgets the ticks before this one, and what it would have gone back for. */
export function forgetHistory (player: PlayerState): void {
  player.historyFrom = player.tick
  if (player.sync && player.sync.goesBack >= player.tick) player.sync = undefined
}
