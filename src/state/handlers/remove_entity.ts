import type { Handler } from './handler.ts'

export const removeEntity: Handler<'remove_entity'> = ({ entities }, packet) => {
  for (const [id, { uniqueId }] of entities) if (uniqueId === packet.entity_id_self) entities.delete(id)
}
