import type { Handler } from './handler.ts'

/** Attribute updates (movement speed, health, hunger, etc.) for the local player. */
export const updateAttributes: Handler<'update_attributes'> = ({ player }, packet) => {
  if (BigInt(packet.runtime_entity_id) !== player.entityId) return
  for (const attr of packet.attributes) player.attributes.set(attr.name, attr.current)
}
