import type { Client } from '../client.ts'
import { breaksNow, digActions } from '../../protocol/codecs/digging.ts'
import { breakBlock } from '../../protocol/codecs/inventory_transaction.ts'
import { playerAuthInput } from '../../protocol/codecs/player_auth_input.ts'
import type { Digging } from '../../state/player.ts'

/** What comes after each stage of digging: from 'go on' the one who digs ends it. */
const NEXT: Partial<Record<Digging['stage'], Digging['stage']>> = { start: 'go on', 'go on': 'go on', end: 'let go', 'at once': 'let go' }

/** The player's input of a tick. The server hears of the player from it only. */
export function sendInput (client: Client): void {
  const { state } = client, { player, globals } = state, { digging } = player
  client.send('player_auth_input', playerAuthInput(state))
  if (digging && !globals.version.digsInInput) {
    for (const action of digActions(state)) client.send('player_action', action)
    if (breaksNow(state)) client.send('inventory_transaction', breakBlock(state, digging))
  }
  const stage = digging && NEXT[digging.stage]
  player.digging = stage && { ...digging, stage }
  player.tick++
  player.teleported = false
}
