import type { Client } from '../client.ts'
import { respawned } from '../../protocol/codecs/player_action.ts'

/** Who is dead asks for the respawn, by itself with the game rule for it, and stands up when the server has a place, as does who has seen the credits. */
export function death (client: Client): void {
  const { state, state: { player, player: { dead }, globals } } = client
  if (dead === 'dead' && globals.rules.get('doimmediaterespawn') === true) client.respawn()
  if (dead !== 'placed' && player.credits !== 'placed') return
  player.dead = player.credits = undefined
  client.send('player_action', respawned(state))
  if (!player.travel) return
  player.travel.moved = true
  // it does not stand and wait for the blocks
  if (player.travel.stage === 'acknowledged' && player.travel.screen === undefined) player.travel = undefined
}
