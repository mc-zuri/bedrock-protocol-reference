import { owesSync } from '../player.ts'
import type { Handler } from './handler.ts'

/** Knockback or server-applied velocity for the local player. */
export const setEntityMotion: Handler<'set_entity_motion'> = ({ player }, packet) => {
  if (BigInt(packet.runtime_entity_id) !== player.entityId) return
  player.velocity = packet.velocity
  if (packet.tick) owesSync(player)
}
