import type { Handler } from './handler.ts'

/** Where an entity is, all of it. The lowest flag: it is on the ground. minecraft-data has the names of the pitch and the yaw the wrong way round. */
export const moveEntity: Handler<'move_entity'> = ({ entities }, { runtime_entity_id: id, position, rotation, flags }) => {
  const entity = entities.get(BigInt(id))
  if (entity) Object.assign(entity, { position, rotation: { pitch: rotation.yaw, yaw: rotation.pitch, headYaw: rotation.head_yaw }, onGround: (flags & 1) === 1 })
}
