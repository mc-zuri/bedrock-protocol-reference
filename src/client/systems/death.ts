import type { Client } from '../client.ts'
import { clearAimAssist } from '../../protocol/codecs/client_camera_aim_assist.ts'
import { playerSound } from '../../protocol/codecs/level_sound_event.ts'
import { respawned } from '../../protocol/codecs/player_action.ts'
import { feet } from './sounds.ts'

/** From where it disappears, above its feet. */
const ABOVE = Math.fround(0.1)

/** Who is dead asks for the respawn, by itself with the game rule for it, and stands up when the server has a place, as does who has seen the credits. */
export function death (client: Client): void {
  const { state, state: { player, player: { dead }, globals, globals: { version: { playerSounds: { dies, named } } } } } = client
  const puff = (sound: 'Disappeared' | 'Reappeared') => {
    const { x, y, z } = player.position
    if (dies) client.send('level_sound_event', playerSound(sound, { x, y: Math.fround(feet(y) + ABOVE), z }, -1, named))
  }
  if (dead && player.vanishes !== undefined && player.tick >= player.vanishes) {
    player.vanishes = undefined
    puff('Disappeared')
  }
  if (dead === 'dead' && globals.rules.get('doimmediaterespawn') === true) client.player.respawn()
  if (dead !== 'placed' && player.credits !== 'placed') return
  player.dead = player.credits = undefined
  // only who has disappeared comes back
  if (dead && player.vanishes === undefined) puff('Reappeared')
  player.vanishes = undefined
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
