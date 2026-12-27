import type { Handler } from './handler.ts'

/** Attribute updates (movement speed, health, hunger, etc.). */
export const updateAttributes: Handler<'update_attributes'> = ({ player, entities }, packet) => {
  const id = BigInt(packet.runtime_entity_id), attributes = id === player.entityId ? player.attributes : entities.get(id)?.attributes
  for (const { name, current } of packet.attributes) attributes?.set(name, current)
}
