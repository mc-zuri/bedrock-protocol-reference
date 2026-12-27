import type { Handler } from './handler.ts'

/** Server signals login and spawn milestones (`player_spawn` marks the player as spawned). */
export const playStatus: Handler<'play_status'> = ({ player }, packet) => {
  if (packet.status === 'player_spawn') player.spawned = true
}
