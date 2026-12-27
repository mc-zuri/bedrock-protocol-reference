import type { Handler } from './handler.ts'

/** Server movement effect (e.g., `GLIDE_BOOST`, `GEYSER_BOOST`) for the local player (`-1` duration = infinite, `<= 0` clears). */
export const movementEffect: Handler<'movement_effect'> = ({ player }, packet) => {
  if (BigInt(packet.runtime_id) !== player.entityId) return
  if (packet.effect_type === 'invalid' || packet.effect_type === -1) return
  const duration = packet.effect_duration >= -1 ? packet.effect_duration : 0
  if (duration === 0) player.movementEffects.delete(packet.effect_type)
  else player.movementEffects.set(packet.effect_type, duration)
}
