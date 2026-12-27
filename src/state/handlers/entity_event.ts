import type { Handler } from './handler.ts'

export const entityEvent: Handler<'entity_event'> = ({ player, entities }, { runtime_entity_id: id, event_id: event }) => {
  if (event === 'death_animation' && BigInt(id) === player.entityId) player.dead ??= 'dead'
  const entity = entities.get(BigInt(id))
  if (entity && event === 'death_animation') entity.dying = true
  if (entity && event === 'firework_particles') entity.burst = true
}
