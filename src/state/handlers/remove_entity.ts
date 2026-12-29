import type { Handler } from './handler.ts'

export const removeEntity: Handler<'remove_entity'> = ({ bosses, entities, player }, packet) => {
  bosses.delete(packet.entity_id_self)
  for (const [id, { uniqueId }] of entities) {
    if (uniqueId !== packet.entity_id_self) continue
    entities.delete(id)
    if (player.riding?.entityId === id) player.riding = undefined
  }
}
