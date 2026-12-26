// What the client says while it breaks a block: in player_auth_input, or in 1.16.201 as a player_action.
import { runtimeId } from './runtime-id.ts'
import type { PacketsOut, Vec3 } from '../packets.ts'
import type { Digging } from '../../state/player.ts'
import type { ClientState } from '../../state/state.ts'

type Name = 'start_break' | 'crack_break' | 'continue_break' | 'predict_break' | 'stop_break' | 'abort_break'
export interface BlockAction { action: Name, position: Vec3, face: number }

/** To a server that breaks blocks itself: it only has to hear when the client thinks that the block is broken. */
const SERVER_BREAKS: Record<Digging['stage'], Name[]> = {
  start: ['start_break'], 'go on': [], end: ['continue_break', 'predict_break'], 'at once': ['start_break', 'predict_break'], 'let go': ['abort_break']
}
/** To one that leaves it to the client: the end goes with an inventory transaction that breaks the block. */
const CLIENT_BREAKS: Record<Digging['stage'], Name[]> = {
  start: ['start_break', 'crack_break'], 'go on': ['crack_break'], end: ['stop_break', 'crack_break'], 'at once': ['start_break', 'stop_break', 'crack_break'], 'let go': ['abort_break']
}

export function blockActions ({ player: { digging }, globals: { serverBreaks } }: ClientState): BlockAction[] {
  if (!digging) return []
  const { position, face, stage } = digging
  return (serverBreaks ? SERVER_BREAKS : CLIENT_BREAKS)[stage].map(action => ({ action, position, face }))
}

/** Whether the client breaks the block itself now. */
export const breaksNow = ({ player: { digging }, globals: { serverBreaks } }: ClientState): boolean =>
  !serverBreaks && (digging?.stage === 'end' || digging?.stage === 'at once')

/** The same as packets of their own; crack_break has another name there. */
export const digActions = (state: ClientState): Array<PacketsOut['player_action']> => blockActions(state).map(({ action, position, face }) => (
  { runtime_entity_id: runtimeId(state.player.entityId, state.globals), action: action === 'crack_break' ? 'continue_break' : action, position, face }))
