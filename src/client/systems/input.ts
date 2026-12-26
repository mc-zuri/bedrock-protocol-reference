import type { Client } from '../client.ts'
import { playerAuthInput } from '../../protocol/codecs/player_auth_input.ts'

/** The player's input of a tick. The server hears of the player from it only. */
export function sendInput (client: Client): void {
  const { player, globals } = client.state
  client.send('player_auth_input', playerAuthInput(player, globals))
  player.tick++
  player.teleported = false
}
