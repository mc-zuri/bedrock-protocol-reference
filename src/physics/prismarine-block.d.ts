// Minimal types for prismarine-block (strict-compatible with skipLibCheck: false).
import type { Registry } from 'prismarine-registry'

export interface EngineBlock {
  readonly name: string
  readonly stateId?: number
  boundingBox?: string
  readonly shapes?: ReadonlyArray<readonly number[]>
  position?: unknown
  liquid?: EngineBlock
}

export interface BlockClass {
  fromStateId: (stateId: number, biomeId: number) => EngineBlock
}

export default function prismarineBlock (registry: Registry): BlockClass
