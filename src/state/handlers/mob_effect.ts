import { owesSync } from '../player.ts'
import type { Handler } from './handler.ts'

/** Potion and status effects applied to or removed from the local player. */
export const mobEffect: Handler<'mob_effect'> = ({ player }, packet) => {
  if (BigInt(packet.runtime_entity_id) !== player.entityId) return
  if (packet.event_id === 'remove' || packet.event_id === 3) player.effects.delete(packet.effect_id)
  else player.effects.set(packet.effect_id, { amplifier: packet.amplifier, duration: packet.duration })
  if (packet.tick) owesSync(player)
}
