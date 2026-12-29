import type { Client } from '../client.ts'
import { sleeps } from '../../protocol/codecs/player_action.ts'

/** Says that the player has lain down, and that it has got up. */
export function sleep (client: Client): void {
  for (const action of client.state.player.sleepSays.splice(0)) client.send('player_action', sleeps(client.state, action))
}

/** Whom the server has woken says so before it lets go of anything. */
export function wakeUp (client: Client): void {
  if (client.state.player.sleepSays[0] !== 'stop_sleeping') return
  sleep(client)
  client.internals.interaction.liftKey()
}
