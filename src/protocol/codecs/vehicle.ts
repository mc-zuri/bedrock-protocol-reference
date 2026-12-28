// What the client tells the server of a vehicle that is its own, before 1.20.60.
import type { PacketsOut, Vec3 } from '../packets.ts'
import type { Context } from '../items.ts'
import { runtimeId } from './runtime-id.ts'

const f = Math.fround
const FLAGS = 248, ON_GROUND = 1, BYTE = 360 / 256

/** An angle as its byte says it, from 0 to 360. */
export function inByte (degrees: number): number {
  const rest = f(degrees % 360), turn = rest >= 180 ? f(rest - 360) : rest < -180 ? f(rest + 360) : rest
  return (Math.trunc(f(turn * f(1 / BYTE))) & 255) * BYTE
}

/** Where it is. The packet's `yaw` is the pitch, and its `pitch` the yaw. */
export const moveVehicle = (context: Pick<Context, 'version'>, entityId: bigint, { position, pitch, yaw, headYaw, onGround }: { position: Vec3, pitch: number, yaw: number, headYaw: number, onGround: boolean }): PacketsOut['move_entity'] => ({
  runtime_entity_id: runtimeId(entityId, context),
  flags: FLAGS | (onGround ? ON_GROUND : 0),
  position,
  rotation: { yaw: inByte(pitch), pitch: inByte(yaw), head_yaw: inByte(headYaw) }
})

/** That it goes at another speed, but not at which, and not even what. */
export const vehicleMotion = (context: Pick<Context, 'version'>): PacketsOut['set_entity_motion'] => ({ runtime_entity_id: runtimeId(0n, context), velocity: { x: 0, y: 0, z: 0 }, tick: 0n })

/** It has come to the ground. */
export const landed = (context: Pick<Context, 'version'>, entityId: bigint): PacketsOut['entity_event'] => ({ runtime_entity_id: runtimeId(entityId, context), event_id: 'fall', data: 0 })

/** How long a paddle has rowed. */
export const row = (playerId: bigint, side: 'right' | 'left', time: number): PacketsOut['animate'] => ({ action_id: `row_${side}`, runtime_entity_id: playerId, data: 0, boat_rowing_time: time, has_swing_source: false })

/** The rider has let go the jump, which it held for up to `strength` percent. */
export const riderJump = (strength: number): PacketsOut['rider_jump'] => ({ jump_strength: strength })

/** The player has got off, by itself. */
export const unlink = (vehicle: bigint, rider: bigint): PacketsOut['set_entity_link'] => ({ link: { ridden_entity_id: vehicle, rider_entity_id: rider, type: 0, immediate: false, rider_initiated: false, angular_velocity: 0 } })
