import type { Handler } from './handler.ts'

const f = Math.fround
/** An angle in a byte. */
const degrees = (byte: number): number => f(f(((byte << 24) >> 24) * 0.00390625) * 360)

/** Where an entity is, only what has changed. */
export const moveEntityDelta: Handler<'move_entity_delta'> = ({ entities }, { runtime_entity_id: id, flags, on_ground: onGround, x, y, z, rot_x: pitch, rot_y: yaw, rot_z: headYaw }) => {
  const entity = entities.get(BigInt(id))
  if (!entity) return
  const { position, rotation } = entity
  entity.position = { x: x ?? position.x, y: y ?? position.y, z: z ?? position.z }
  entity.rotation = { pitch: pitch === undefined ? rotation.pitch : degrees(pitch), yaw: yaw === undefined ? rotation.yaw : degrees(yaw), headYaw: headYaw === undefined ? rotation.headYaw : degrees(headYaw) }
  entity.onGround = flags?.on_ground ?? onGround ?? false
}
