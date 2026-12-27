// Minimal types for prismarine-physics' Bedrock engine.
import type { Registry } from 'prismarine-registry'
import type { Vec3 as Vector3 } from 'vec3'
import type { AuthInputPhysics } from '../protocol/codecs/player_auth_input.ts'
import type { EngineBlock } from './prismarine-block.d.ts'

export interface EngineWorld {
  getBlock: (pos: { x: number, y: number, z: number }) => EngineBlock | null
}

export interface EngineControl {
  forward?: boolean
  back?: boolean
  left?: boolean
  right?: boolean
  jump?: boolean
  sneak?: boolean
  sprint?: boolean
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
  attributes?: Record<string, unknown>
  bedrock?: unknown
}

export interface EngineFrame {
  t: number
  control: EngineControl
  bedrockYaw: number
  bedrockPitch: number
}

export interface BedrockPhysics {
  readonly eyeHeight: number
  simulatePlayer: (body: EngineBody, world: EngineWorld) => EngineBody
  playerAuthInput: (body: EngineBody) => AuthInputPhysics
}

export interface BedrockSession {
  handlePacket: (name: string, params: unknown) => boolean
  tick: (body: EngineBody, frame: EngineFrame) => EngineBody
}

export interface PrismarinePhysicsModule {
  Physics: (registry: Registry, world: EngineWorld) => BedrockPhysics
  BedrockSession: new (options: { physics: BedrockPhysics, world: EngineWorld }) => BedrockSession
}

declare const prismarinePhysics: PrismarinePhysicsModule
export default prismarinePhysics
