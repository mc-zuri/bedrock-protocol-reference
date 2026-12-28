import { owesSync } from '../player.ts'
import type { Handler } from './handler.ts'

/** Potion and status effects applied to or removed from the local player. For one of the vehicle that it steers the client goes back, too. */
export const mobEffect: Handler<'mob_effect'> = ({ player }, packet) => {
  const id = BigInt(packet.runtime_entity_id), own = id === player.entityId
  if (!own && !(player.steers && id === player.riding?.entityId)) return
  const removed = packet.event_id === 'remove' || packet.event_id === 3
  if (own && removed) player.effects.delete(packet.effect_id)
  else if (own) player.effects.set(packet.effect_id, { amplifier: packet.amplifier, duration: packet.duration })
  // one that has run out by itself is gone already
  if (!removed || packet.duration !== 0) owesSync(player, packet.tick && BigInt(packet.tick as bigint))
}
