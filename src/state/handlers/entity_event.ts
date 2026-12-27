import type { Handler } from './handler.ts'

export const entityEvent: Handler<'entity_event'> = ({ entities }, { runtime_entity_id: id, event_id: event }) => {
  const entity = entities.get(BigInt(id))
  if (entity && event === 'death_animation') entity.dying = true
}
