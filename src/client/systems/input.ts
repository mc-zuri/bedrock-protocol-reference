import type { Client } from '../client.ts'
import { breaksNow, digActions } from '../../protocol/codecs/digging.ts'
import { breakBlock } from '../../protocol/codecs/inventory_transaction.ts'
import { movePlayer } from '../../protocol/codecs/move_player.ts'
import { playerAuthInput, type AuthInputPhysics, type InputSnapshot } from '../../protocol/codecs/player_auth_input.ts'
import type { Digging } from '../../state/player.ts'

/** What comes after each stage of digging: from 'go on' the one who digs ends it. */
const NEXT: Partial<Record<Digging['stage'], Digging['stage']>> = { start: 'go on', 'go on': 'go on', end: 'let go', 'at once': 'let go' }

/** The player's input of a tick: player_auth_input under server authority, or move_player under client authority. */
export function sendInput (client: Client, input?: InputSnapshot, physics?: AuthInputPhysics): void {
  const { state } = client, { player, globals } = state, { digging } = player
  if (player.movementAuthority === 'client') {
    client.send('move_player', movePlayer(state, player.onGround))
  } else {
    client.send('player_auth_input', playerAuthInput(state, { ...(input && { input }), ...(physics && { physics }) }))
  }
  if (digging && (!globals.version.digsInInput || player.movementAuthority === 'client')) {
    for (const action of digActions(state)) client.send('player_action', action)
    if (breaksNow(state)) client.send('inventory_transaction', breakBlock(state, digging))
  }
  const stage = digging && NEXT[digging.stage]
  player.digging = stage && { ...digging, stage }
  player.tick++
  player.teleported = false
}
