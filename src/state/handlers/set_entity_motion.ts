import { owesSync } from '../player.ts'
import type { Handler } from './handler.ts'

/** The velocity that the server gives an entity: knockback, when it is the player. */
export const setEntityMotion: Handler<'set_entity_motion'> = ({ player, entities }, packet) => {
  const id = BigInt(packet.runtime_entity_id)
  if (id !== player.entityId) {
    const other = entities.get(id)
    if (other) other.velocity = packet.velocity
    return
  }
  player.velocity = packet.velocity
  owesSync(player, packet.tick)
}
