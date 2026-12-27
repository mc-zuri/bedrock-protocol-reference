import { MoveMode } from '../enums.ts'
import type { PacketsOut, Vec3 } from '../packets.ts'

export interface MovePlayerContext {
  readonly player: {
    readonly entityId: bigint
    readonly position: Vec3
    readonly rotation: { readonly pitch: number, readonly yaw: number }
    readonly onGround: boolean
  }
}

export interface MovePlayerOverrides {
  readonly position?: Vec3
  readonly pitch?: number
  readonly yaw?: number
  readonly headYaw?: number
  /** Server-bound mode: `normal` on foot, `rotation` (`OnlyHeadRot`) while riding a vehicle. */
  readonly mode?: MoveMode
  readonly onGround?: boolean
  /** Vehicle runtime entity id from `set_entity_link` when riding, or `0` on foot. */
  readonly riddenRuntimeId?: number
  readonly tick?: bigint
}

/** Reports the player's position under client-authoritative movement or before 1.20.50 (spawn and landing). */
export function movePlayer ({ player }: MovePlayerContext, overrides: MovePlayerOverrides = {}): PacketsOut['move_player'] {
  const pitch = overrides.pitch ?? player.rotation.pitch
  const yaw = overrides.yaw ?? player.rotation.yaw
  return {
    runtime_id: Number(player.entityId),
    position: overrides.position ?? player.position,
    pitch,
    yaw,
    head_yaw: overrides.headYaw ?? yaw,
    mode: overrides.mode ?? MoveMode.Normal,
    on_ground: overrides.onGround ?? player.onGround,
    ridden_runtime_id: overrides.riddenRuntimeId ?? 0,
    tick: overrides.tick ?? 0n
  }
}
