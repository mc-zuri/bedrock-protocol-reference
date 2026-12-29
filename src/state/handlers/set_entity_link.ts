import type { Handler } from './handler.ts'
import { withUniqueId } from '../unique-id.ts'

/** Who sits in what: 0 is nothing any more, 1 steers it and 2 only sits in it. */
export const setEntityLink: Handler<'set_entity_link'> = ({ player, entities }, { link }) => {
  if (link.rider_entity_id !== player.uniqueId) return
  const entityId = withUniqueId(entities, link.ridden_entity_id)
  if (link.type === 0) player.riding = undefined
  else if (entityId !== undefined) player.riding = { entityId, driver: link.type === 1, angularVelocity: link.angular_velocity ?? 0 }
}
