import type { Handler } from './handler.ts'
import { blockKey } from '../world.ts'

/** 65535 is the whole block, or all the rain. */
const WHOLE = 65535

/** A player breaks a block: the cracks grow by this much in a tick. Or the weather changes. */
export const levelEvent: Handler<'level_event'> = ({ environment, world }, { event, position, data }) => {
  if (event === 'block_start_break' || event === 'block_break_speed') world.breaking.set(blockKey(position), data / WHOLE)
  if (event === 'block_stop_break') world.breaking.delete(blockKey(position))
  if (event === 'start_rain') environment.rain = data / WHOLE
  if (event === 'start_thunder') environment.thunder = data / WHOLE
  if (event === 'stop_rain') environment.rain = 0
  if (event === 'stop_thunder') environment.thunder = 0
}
