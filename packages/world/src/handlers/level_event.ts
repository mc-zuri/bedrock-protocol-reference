import { blockKey } from '../state.ts'
import type { Handler } from './handler.ts'

/** 65535 is the whole block. */
const WHOLE = 65535

/** A player breaks a block: the cracks grow by this much in a tick. */
export const levelEvent: Handler<'level_event'> = ({ event, position, data }, state) => {
  if (event === 'block_start_break' || event === 'block_break_speed') state.breaking.set(blockKey(position), data / WHOLE)
  if (event === 'block_stop_break') state.breaking.delete(blockKey(position))
}
