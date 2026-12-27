// What the client says while it breaks a block: in player_auth_input, or in 1.16.201 as a player_action.
import { runtimeId } from './runtime-id.ts'
import type { BlockFace } from '../enums.ts'
import type { Context } from '../items.ts'
import type { PacketsOut, Vec3 } from '../packets.ts'

export type DigStage = 'start' | 'go on' | 'end' | 'at once' | 'let go'

/** A block that the player breaks. */
export interface Digging {
  position: Vec3
  face: BlockFace
  /** What the next input says: 'at once' is the start and the end in one. */
  stage: DigStage
}

export interface DiggingContext {
  readonly player: { readonly entityId: bigint, readonly digging?: Digging | undefined }
  readonly globals: Pick<Context, 'version'> & { readonly serverBreaks: boolean }
}

type Name = 'start_break' | 'crack_break' | 'continue_break' | 'predict_break' | 'stop_break' | 'abort_break'
export interface BlockAction { action: Name, position: Vec3, face: BlockFace }

/** To a server that breaks blocks itself: it only has to hear when the client thinks that the block is broken. */
const SERVER_BREAKS: Record<DigStage, Name[]> = {
  start: ['start_break'], 'go on': [], end: ['continue_break', 'predict_break'], 'at once': ['start_break', 'predict_break'], 'let go': ['abort_break']
}
/** To one that leaves it to the client: the end goes with an inventory transaction that breaks the block. */
const CLIENT_BREAKS: Record<DigStage, Name[]> = {
  start: ['start_break', 'crack_break'], 'go on': ['crack_break'], end: ['stop_break', 'crack_break'], 'at once': ['start_break', 'stop_break', 'crack_break'], 'let go': ['abort_break']
}

export function blockActions ({ player: { digging }, globals: { serverBreaks } }: DiggingContext): BlockAction[] {
  if (!digging) return []
  const { position, face, stage } = digging
  return (serverBreaks ? SERVER_BREAKS : CLIENT_BREAKS)[stage].map(action => ({ action, position, face }))
}

/** Whether the client breaks the block itself now. */
export const breaksNow = ({ player: { digging }, globals: { serverBreaks } }: DiggingContext): boolean =>
  !serverBreaks && (digging?.stage === 'end' || digging?.stage === 'at once')

/** The same as packets of their own; crack_break has another name there. */
export const digActions = (state: DiggingContext): Array<PacketsOut['player_action']> => blockActions(state).map(({ action, position, face }) => (
  { runtime_entity_id: runtimeId(state.player.entityId, state.globals), action: action === 'crack_break' ? 'continue_break' : action, position, face }))
