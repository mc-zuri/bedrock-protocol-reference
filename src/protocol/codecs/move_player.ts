import type { PacketsOut, Vec3 } from '../packets.ts'

export interface MovePlayerContext {
  readonly player: {
    readonly entityId: bigint
    readonly position: Vec3
    readonly rotation: { readonly pitch: number, readonly yaw: number }
    readonly tick: bigint
  }
}

/** Reports the player's position under client-authoritative movement or before 1.20.50 at spawn. */
export const movePlayer = ({ player: { entityId, position, rotation: { pitch, yaw }, tick } }: MovePlayerContext, onGround = true): PacketsOut['move_player'] => ({
  runtime_id: Number(entityId),
  position,
  pitch,
  yaw,
  head_yaw: yaw,
  mode: 'normal',
  on_ground: onGround,
  ridden_runtime_id: 0,
  tick
})
