// The client says what it predicts the player with, some time after the server has changed how the player moves.
import type { Client } from '../client.ts'
import { predictionSync } from '../../protocol/codecs/client_movement_prediction_sync.ts'

const EVERY = 20n, AFTER = 200n

/** Before the input of a tick: 200 ticks later, or every 20 ticks it counts one down. */
export function syncPrediction (client: Client): void {
  const { player, globals: { version: { predictionSync: at } } } = client.state, { sync } = player
  if (!sync || at === undefined || (at === 'after 200' ? player.tick - sync.goesBack < AFTER : player.tick % EVERY !== at || sync.since === player.tick)) return
  player.sync = at !== 'after 200' && sync.left > 1 ? { ...sync, left: sync.left - 1 } : undefined
  if (player.sync) return
  // it is about who the client moves: in a ride that it steers there is no one, and it is not said later
  if (!player.steers) client.send('client_movement_prediction_sync', player.predicts!)
  if (sync.asked === player.tick) player.sync = { ...sync, left: 10, since: player.tick }
}

/** At the end of a tick: what the server says after that is not in it. */
export function writePrediction ({ state, state: { player } }: Client): void {
  player.predicts = player.sync && predictionSync(state, player.moves)
}
