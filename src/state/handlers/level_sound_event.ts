import type { Handler } from './handler.ts'

/** Who the server lets disappear first makes no sound of its own any more. */
export const levelSoundEvent: Handler<'level_sound_event'> = ({ player }, { sound_id: sound, position: { x, z } }) => {
  if (player.vanishes !== undefined && String(sound).toLowerCase() === 'disappeared' && Math.hypot(player.position.x - x, player.position.z - z) < 1) player.vanishes = undefined
}
