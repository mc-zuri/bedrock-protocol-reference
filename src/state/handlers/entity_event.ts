import type { Handler } from './handler.ts'

/** The ticks for which a body falls over, before it disappears. */
const DYING = 20n

export const entityEvent: Handler<'entity_event'> = ({ player, entities }, { runtime_entity_id: id, event_id: event }) => {
  if (event === 'death_animation' && BigInt(id) === player.entityId && !player.dead) {
    player.dead = 'dead'
    player.vanishes = player.tick + DYING
  }
  const entity = entities.get(BigInt(id))
  if (entity && event === 'death_animation') entity.dying = true
  if (entity && event === 'firework_particles') entity.burst = true
  if (entity && event === 'fish_hook_hook') entity.bites = true
}
