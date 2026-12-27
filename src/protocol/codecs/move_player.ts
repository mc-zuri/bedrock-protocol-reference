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
  readonly onGround?: boolean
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
    mode: 'normal',
    on_ground: overrides.onGround ?? player.onGround,
    ridden_runtime_id: 0,
    tick: overrides.tick ?? 0n
  }
}
