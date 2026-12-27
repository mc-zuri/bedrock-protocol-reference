// BedrockPhysicsEngine: wraps prismarine-physics' Bedrock engine and BedrockSession behind PhysicsEngine.
import prismarinePhysics, { type BedrockPhysics, type BedrockSession, type EngineBody, type EngineControl, type EngineWorld } from 'prismarine-physics'
import { Vec3 as Vector3 } from 'vec3'
import type { AuthInputPhysics } from '../protocol/codecs/player_auth_input.ts'
import type { Vec3 } from '../protocol/packets.ts'
import type { PacketIn } from '../protocol/wire.ts'
import type { LatchedInput } from '../state/input.ts'
import type { ClientState } from '../state/state.ts'
import type { PhysicsEngine } from './types.ts'
import { createWorldAdapter } from './world-adapter.ts'

const f = Math.fround

export interface BedrockPhysicsOptions {
  /** Whether Bedrock auto-jump is enabled (vanilla default: true). */
  autoJump?: boolean
}

export interface BodyStart {
  /** Player feet position (not eyes). */
  readonly position: Vec3
  readonly velocity: Vec3
  readonly onGround: boolean
  readonly collidedVertically: boolean
  readonly collidedHorizontally: boolean
}

function makeBody (start: BodyStart, autoJump: boolean): EngineBody {
  return {
    pos: new Vector3(start.position.x, start.position.y, start.position.z),
    vel: new Vector3(start.velocity.x, start.velocity.y, start.velocity.z),
    onGround: start.onGround,
    isCollidedVertically: start.collidedVertically,
    isCollidedHorizontally: start.collidedHorizontally,
    jumpTicks: 0,
    autoJump,
    attributes: {}
  }
}

export class BedrockPhysicsEngine implements PhysicsEngine {
  autoJump: boolean

  private state: ClientState | undefined
  private world: EngineWorld | undefined
  private physics: BedrockPhysics | undefined
  private session: BedrockSession | undefined
  private body: EngineBody
  private startGame: unknown
  /** Where the feet are when the tick begins. */
  private feet = 0

  constructor ({ autoJump = true }: BedrockPhysicsOptions = {}) {
    this.autoJump = autoJump
    this.body = makeBody({ position: { x: 0, y: 0, z: 0 }, velocity: { x: 0, y: 0, z: 0 }, onGround: true, collidedVertically: true, collidedHorizontally: false }, autoJump)
  }

  /** Standing eye height above feet from the attached physics engine (or vanilla default before attach). */
  get eyeHeight (): number { return this.physics?.eyeHeight ?? 1.6200100183486938 }

  attach (state: ClientState): void {
    this.state = state
    this.world = createWorldAdapter(state.world, () => this.feet)
    this.physics = prismarinePhysics.Physics(state.globals.registry, this.world)
    this.session = new prismarinePhysics.BedrockSession({ physics: this.physics, world: this.world })
  }

  handlePacket (packet: PacketIn): void {
    if (!this.session || !this.physics) return
    if (packet.name === 'start_game') {
      this.startGame = packet.params
      const raw = packet.params as Record<string, unknown>
      const at = (packet.params.player_position ?? raw['spawn']) as Vec3 | undefined
      if (at) this.placeEyes(at)
    } else if (packet.name === 'respawn' && (packet.params.state === 1 || String(packet.params.state) === 'ready_to_spawn')) {
      const p = packet.params
      const at = p.position ?? (p.x !== undefined && p.y !== undefined && p.z !== undefined ? { x: p.x, y: p.y, z: p.z } : undefined)
      if (at) this.placeEyes(at)
    } else if (packet.name === 'movement_effect' && packet.params.effect_duration > 0) {
      // prismarine-physics halves positive movement_effect durations (GLIDE_BOOST_RATE = 2) because older minecraft-data decoded zigzag32 as varint.
      this.session.handlePacket(packet.name, { ...packet.params, effect_duration: packet.params.effect_duration * 2 })
      return
    }
    this.session.handlePacket(packet.name, packet.params)
  }

  /** Resets the simulation session and body to a known feet position/velocity (useful for recording replay and test isolation). */
  reset (start: BodyStart): void {
    if (!this.physics || !this.world || !this.state) throw new Error('BedrockPhysicsEngine must be attached to a Client before reset()')
    this.session = new prismarinePhysics.BedrockSession({ physics: this.physics, world: this.world })
    if (this.startGame !== undefined) this.session.handlePacket('start_game', this.startGame)
    this.body = makeBody(start, this.autoJump)
    this.state.player.position = { x: start.position.x, y: f(f(start.position.y) + f(this.physics.eyeHeight)), z: start.position.z }
    this.state.player.velocity = { ...start.velocity }
    this.state.player.onGround = start.onGround
    this.state.player.wasOnGround = start.onGround
    this.state.player.lastReported = undefined
  }

  step (state: ClientState, input: LatchedInput): AuthInputPhysics {
    if (!this.physics || !this.session) this.attach(state)
    const physics = this.physics!, session = this.session!
    this.body.gameMode = String(state.player.gameMode)
    this.body.autoJump = this.autoJump
    const control: EngineControl = { ...input.held, ...(input.raw ? { raw: input.raw } : {}) }
    this.feet = this.body.pos.y
    session.tick(this.body, {
      t: Number(state.player.tick),
      control,
      bedrockYaw: input.camera.yaw,
      bedrockPitch: input.camera.pitch
    })
    const fields = physics.playerAuthInput(this.body)
    state.player.position = fields.position
    state.player.velocity = { x: this.body.vel.x, y: this.body.vel.y, z: this.body.vel.z }
    state.player.onGround = Boolean(this.body.onGround)
    return fields
  }

  private placeEyes (eyes: Vec3): void {
    this.body.pos.set(eyes.x, f(f(eyes.y) - f(this.eyeHeight)), eyes.z)
    this.body.vel.set(0, 0, 0)
  }
}
