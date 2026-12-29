// What the client says while it breaks a block: in player_auth_input, or in 1.16.201 as a player_action.
import { runtimeId } from './runtime-id.ts'
import type { BlockFace } from '../enums.ts'
import type { Told } from './inventory_transaction.ts'
import type { Context } from '../items.ts'
import type { GameMode, PacketsOut, Vec3 } from '../packets.ts'

export type DigStage = 'start' | 'next' | 'go on' | 'end' | 'at once' | 'start and end' | 'let go'

/** A block that the player breaks. */
export interface Digging {
  position: Vec3
  face: BlockFace
  /** What the next input says: 'next' is the start of a block right after another one, 'at once' the start and the end in one, of a block that
   * takes no time, and 'start and end' of one that takes a tick. */
  stage: DigStage
  /** Of the next block: the one before it. */
  last?: Vec3 | undefined
  /** Of a block that is let go before its end: how much of it is broken, 0 to 1. */
  progress?: number | undefined
  /** What the end has done to the tool, before the input says it. */
  told?: Told | undefined
}

export interface DiggingContext {
  readonly player: { readonly entityId: bigint, readonly gameMode: GameMode, readonly digging?: Digging | undefined }
  readonly globals: Pick<Context, 'version'> & { readonly serverBreaks: boolean }
}

type Name = 'start_break' | 'crack_break' | 'continue_break' | 'predict_break' | 'stop_break' | 'abort_break'
export interface BlockAction { action: Name, position: Vec3, face: BlockFace }

/** To a server that breaks blocks itself: it only has to hear when the client thinks that the block is broken. */
const SERVER_BREAKS: Record<DigStage, Name[]> = {
  start: ['start_break'], next: ['continue_break'], 'go on': [], end: ['continue_break', 'predict_break'], 'at once': ['start_break', 'predict_break'],
  'start and end': ['start_break', 'continue_break', 'predict_break'], 'let go': ['abort_break']
}
/** To one that leaves it to the client: the end goes with an inventory transaction that breaks the block. */
const CLIENT_BREAKS: Record<DigStage, Name[]> = {
  start: ['start_break', 'crack_break'], next: ['abort_break', 'start_break', 'crack_break'], 'go on': ['crack_break'], end: ['stop_break', 'crack_break'], 'at once': ['start_break', 'stop_break', 'crack_break'],
  'start and end': ['start_break', 'stop_break', 'crack_break'], 'let go': ['abort_break']
}

export function blockActions ({ player: { digging, gameMode }, globals: { serverBreaks, version } }: DiggingContext): BlockAction[] {
  // until 1.21.50 nothing is let go in creative: what breaks at once is gone
  if (!digging || ((!serverBreaks || version.protocol < 776) && gameMode === 'creative' && digging.stage === 'let go')) return []
  const { position, face, last = position, stage, progress = 0 } = digging
  return (serverBreaks ? SERVER_BREAKS : CLIENT_BREAKS)[stage].map(action => action === 'abort_break'
    // it has the progress in percent in place of the face
    ? { action, position: last, face: Math.floor(Math.fround(progress * 100)) as BlockFace }
    : { action, position, face })
}

const ENDS: ReadonlySet<DigStage> = new Set<DigStage>(['end', 'at once', 'start and end'])

/** Whether the client breaks the block itself now. */
/** Whether it takes its time: what breaks at once does not wear a tool. */
export const wearsTool = ({ player: { digging } }: Pick<DiggingContext, 'player'>): boolean => digging?.stage === 'end' || digging?.stage === 'start and end'

export const breaksNow = ({ player: { digging }, globals: { serverBreaks } }: DiggingContext): boolean =>
  !serverBreaks && digging !== undefined && ENDS.has(digging.stage)

/** What creative has besides, before the input that breaks the block. */
export const destroysBlock = ({ player: { entityId, digging, gameMode }, globals }: DiggingContext): PacketsOut['player_action'] | undefined =>
  gameMode === 'creative' && digging && ENDS.has(digging.stage)
    ? { runtime_entity_id: runtimeId(entityId, globals), action: 'creative_player_destroy_block', position: digging.position, result_position: { x: 0, y: 0, z: 0 }, face: digging.face }
    : undefined

/** The same as packets of their own; crack_break has another name there, and what breaks at once has no cracks. */
export function digActions (state: DiggingContext): Array<PacketsOut['player_action']> {
  const { player: { entityId, gameMode, digging }, globals } = state
  const actions = blockActions(state).filter(({ action }) => digging?.stage !== 'at once' || (action !== 'crack_break' && !(gameMode === 'creative' && action === 'start_break')))
  return actions.map(({ action, position, face }) => (
    { runtime_entity_id: runtimeId(entityId, globals), action: action === 'crack_break' ? 'continue_break' : action, position: action === 'stop_break' ? { x: 0, y: 0, z: 0 } : position, face: action === 'stop_break' ? 0 : face }))
}
