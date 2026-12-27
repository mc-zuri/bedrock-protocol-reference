import type { PacketsOut } from '../packets.ts'
import type { VersionInfo } from '../version-info.ts'

export interface PredictionSyncState {
  readonly player: {
    readonly uniqueId: bigint
    readonly metadata: ReadonlyMap<string, unknown>
    readonly attributes: ReadonlyMap<string, number>
    readonly abilities: { readonly flying: boolean }
  }
  readonly globals: { readonly version: VersionInfo }
}

const MOVING = 34n

const bitsOf = (flags: unknown): bigint => BigInt.asUintN(64, BigInt((flags as { _value?: bigint | string } | undefined)?._value ?? 0))

/** What the client goes by when it predicts the player: what the server has said last, and whether the player holds a key to move. */
export function predictionSync ({ player: { uniqueId, metadata, attributes, abilities } }: PredictionSyncState, moves: boolean): PacketsOut['client_movement_prediction_sync'] {
  const number = (name: string, otherwise: number) => { const value = metadata.get(name); return typeof value === 'number' ? value : otherwise }
  const attribute = (name: string, otherwise: number) => attributes.get(`minecraft:${name}`) ?? otherwise
  const flags = bitsOf(metadata.get('flags')) & ~(1n << MOVING) | (moves ? 1n << MOVING : 0n)
  return {
    data_flags: bitsOf(metadata.get('flags_extended')) << 64n | flags,
    bounding_box: { scale: number('scale', 1), width: number('boundingbox_width', 0.6), height: number('boundingbox_height', 1.8) },
    movement_speed: attribute('movement', 0.1),
    underwater_movement_speed: attribute('underwater_movement', 0.02),
    lava_movement_speed: attribute('lava_movement', 0.02),
    jump_strength: 0,
    health: attribute('health', 20),
    hunger: attribute('player.hunger', 20),
    unknown_attribute_1: 1, unknown_attribute_2: 0, unknown_attribute_3: 1,
    entity_runtime_id: BigInt.asUintN(64, uniqueId << 1n ^ uniqueId >> 63n),
    is_flying: abilities.flying
  } as unknown as PacketsOut['client_movement_prediction_sync']
}
