import type { Client } from '../client.ts'
import { clearAimAssist } from '../../protocol/codecs/client_camera_aim_assist.ts'
import { respawned } from '../../protocol/codecs/player_action.ts'

/** Who is dead asks for the respawn, by itself with the game rule for it, and stands up when the server has a place, as does who has seen the credits. */
export function death (client: Client): void {
  const { state, state: { player, player: { dead }, globals } } = client
  if (dead === 'dead' && globals.rules.get('doimmediaterespawn') === true) client.respawn()
  if (dead !== 'placed' && player.credits !== 'placed') return
  player.dead = player.credits = undefined
  client.send('player_action', respawned(state))
  const { travel } = player
  if (!travel) return
  travel.moved = true
  if (travel.stage !== 'acknowledged' || travel.screen !== undefined) return
  // it does not stand and wait for the blocks
  player.travel = undefined
  const aim = clearAimAssist(globals, state.input.aimAssist)
  if (aim) client.send('client_camera_aim_assist', aim)
}
