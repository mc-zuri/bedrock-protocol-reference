import type { Handler } from './handler.ts'

/** Somebody picks up what lies there. `remove_entity` takes it away. */
export const takeItemEntity: Handler<'take_item_entity'> = ({ entities }, packet) => {
  const entity = entities.get(BigInt(packet.runtime_entity_id))
  if (entity) entity.takenBy = BigInt(packet.target)
}
