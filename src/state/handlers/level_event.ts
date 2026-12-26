import type { Handler } from './handler.ts'
import { blockKey } from '../world.ts'

/** 65535 is the whole block. */
const WHOLE = 65535

/** A player breaks a block: the cracks grow by this much in a tick. */
export const levelEvent: Handler<'level_event'> = ({ world }, { event, position, data }) => {
  if (event === 'block_start_break' || event === 'block_break_speed') world.breaking.set(blockKey(position), data / WHOLE)
  if (event === 'block_stop_break') world.breaking.delete(blockKey(position))
}
