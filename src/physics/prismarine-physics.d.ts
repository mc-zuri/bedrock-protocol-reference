// Minimal types for prismarine-physics' Bedrock engine.
import type { Registry } from 'prismarine-registry'
import type { Vec3 as Vector3 } from 'vec3'
import type { AuthInputPhysics } from '../protocol/codecs/player_auth_input.ts'
import type { EngineBlock } from './prismarine-block.d.ts'

export interface EngineWorld {
  getBlock: (pos: { x: number, y: number, z: number }) => EngineBlock | null
  /** The boats near a box: they are solid. */
  solidEntityBoxes?: (query: Box) => Box[]
  dolphinsNear?: (query: Box) => boolean
  /** How far a piston's arm is out, 0 to 1. */
  pistonProgress?: (x: number, y: number, z: number) => number | undefined
}

export interface Box { minX: number, minY: number, minZ: number, maxX: number, maxY: number, maxZ: number }

export interface EngineVehicle {
  /** The unique id. */
  id: bigint
  /** The runtime id: the engine does not read it. */
  entityId: bigint
  kind: string
  pos: Vector3
  vel: Vector3
  posPrev?: { x: number, y: number, z: number }
  yaw: number
  pitch: number
  /** The client moves it, and not the server. */
  predicted: boolean
  controlling: boolean
  seat: { x: number, y: number, z: number }
  /** The rotation that the client last drew it at. */
  renderYaw?: number
  undrawn?: boolean
  /** The rider only asks to get off: the server takes it off. */
  serverAuthOnlyDismount?: boolean
  angularVelocity: number
  /** How many ticks the client has had it, where its paddles and waves go by that. */
  age?: number | undefined
  /** Where it collides: from its position when there is none. */
  box?: Box | undefined
  buoyancyData: string | undefined
  onGround?: boolean
  /** The engine does not read it: a boat that stood on a block when the player got on. */
  stood?: boolean
  width?: number
  height?: number
  movementSpeed?: number | undefined
  jumpStrength?: number | undefined
  canPowerJump?: boolean
  /** What the engine has of one that is steered. The left paddle comes first. */
  boat?: { paddles: readonly [{ rowTime: number }, { rowTime: number }], buoyancy: { timer: number } } | undefined
  horse?: { standing: boolean, standAnimO: number } | undefined
}

interface At { x: number, y: number, z: number }
interface Turn { x: number, y: number }
export interface Interpolator { pos: At, rot: Turn, headYaw: number, positionSteps: number, rotationSteps: number, headYawSteps: number }

/** How the client follows an entity. Times are in nanoseconds. */
export interface PredictedMovement {
  readonly accepting: boolean
  readonly interpolator: Interpolator
  /** What it still goes by: the last one alone when it has got there. */
  readonly items: readonly unknown[]
  addActor: (pos: At, rot: Turn, headYaw: number, velocity: At, time: number) => void
  addMove: (pos: At, rot: Turn, headYaw: number, full: boolean, time: number) => void
  addMotion: (velocity: At, onGround: boolean, time: number) => void
  tick: (now: number, entity: { pos: At, rot: Turn, headYaw?: number, onGround?: boolean }, clientPredicted: boolean, playerControl: boolean) => { outcome: string, setPos?: At, setRot?: Turn }
  /** Before 1.21.0 it goes to its last item before it stays there: with a rider. */
  finishes: boolean
  /** Forgets the moves until now, but not when the last one came. */
  forget: () => void
  step: (pos: At, rot: Turn) => { pos: At, rot: Turn, rotPrev: Turn }
}

export interface EngineControl {
  forward?: boolean
  back?: boolean
  left?: boolean
  right?: boolean
  jump?: boolean
  sneak?: boolean
  sprint?: boolean
  screen?: boolean
  raw?: Readonly<Record<string, boolean>>
}

export interface EngineBody {
  pos: Vector3
  vel: Vector3
  onGround?: boolean
  isCollidedHorizontally?: boolean
  isCollidedVertically?: boolean
  jumpTicks?: number
  control?: EngineControl
  bedrockYaw?: number
  bedrockPitch?: number
  gameMode?: string
  autoJump?: boolean
  flying?: boolean
  mayFly?: boolean
  noClip?: boolean
  instabuild?: boolean
  flySpeed?: number | undefined
  verticalFlySpeed?: number | undefined
  elytraEquipped?: boolean
  elytraFlying?: boolean
  /** In radians, up is positive: of a copy that mineflayer-pathfinder has made. */
  pitch?: number
  leatherBoots?: boolean
  depthStrider?: number
  soulSpeed?: number
  swiftSneak?: number
  attributes?: Record<string, { base: number, current: number } | undefined>
  speed?: number
  slowness?: number
  usingItem?: boolean
  itemUseStarted?: boolean
  /** Used in this tick, in the air. */
  fireworkUsed?: boolean
  /** The ticks a glide is boosted for, -1 for as long as it is set. */
  fireworkRocketDuration?: number
  /** The level of Riptide on a trident that is let go in this tick, in water. */
  riptideLaunch?: number
  isInWater?: boolean
  vehicle?: EngineVehicle | undefined
  /** What the client draws for a big wave under a boat, 0 to 1. */
  bigWaveRoll?: () => number
  bedrock?: { aabb: Box, flying?: boolean, fallDistance: number, entrySpeed?: { x: number, y: number, z: number } | undefined, wasJumping?: boolean, wasJumpingBefore?: boolean, jumpRidingTicks?: number, jumpRidingScale?: number, sneaking?: boolean, sprinting?: boolean, gliding?: boolean, spinning?: boolean, swimming?: boolean, height?: number, eyeOffset: number }
}

export interface EngineFrame {
  t: number
  control: EngineControl
  bedrockYaw: number
  bedrockPitch: number
  usingItem?: boolean | undefined
  itemUseStarted?: boolean | undefined
  fireworkUsed?: boolean | undefined
  riptideLaunch?: number | undefined
}

export interface BedrockPhysics {
  readonly eyeHeight: number
  /** Of an angle in degrees, as the build computes them. */
  sinCosDeg: (degrees: number) => { sin: number, cos: number }
  simulatePlayer: (body: EngineBody, world: EngineWorld) => EngineBody
  playerAuthInput: (body: EngineBody) => AuthInputPhysics
  /** Puts the rider next to its vehicle. */
  dismount: (body: EngineBody, world: EngineWorld, byRider: boolean) => void
  /** The cell of the block that the player stands on; the one of its eyes when nothing solid is 0.2 under its feet, as on a boat. */
  standingOn: (body: EngineBody) => { x: number, y: number, z: number }
  /** Farmland or mud that becomes a whole block lifts who stands in it. */
  blockReplaced: (body: EngineBody, at: { x: number, y: number, z: number }, before: string) => void
}

export interface BedrockSession {
  handlePacket: (name: string, params: unknown) => boolean
  tick: (body: EngineBody, frame: EngineFrame) => EngineBody
  /** Runs it in the tick `at`, after what the packets before it do. */
  schedule: (run: () => void, at: number) => void
}

export interface PrismarinePhysicsModule {
  Physics: (registry: Registry, world: EngineWorld) => BedrockPhysics
  PredictedMovement: new (options: { time: number, sequence: { next: number }, interpolates: boolean, /** how the builds before 1.26.20 round */ fastMath: boolean, /** before 1.21.0: does not go back from a start that is still to come */ waits: boolean }) => PredictedMovement
  BedrockSession: new (options: { physics: BedrockPhysics, world: EngineWorld }) => BedrockSession
}

declare const prismarinePhysics: PrismarinePhysicsModule
export default prismarinePhysics
