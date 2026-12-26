import type { Handler } from './handler.ts'

export const removeEntity: Handler<'remove_entity'> = (packet, state) => {
  for (const [id, { uniqueId }] of state.entities) if (uniqueId === packet.entity_id_self) state.entities.delete(id)
}
