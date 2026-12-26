import { blockKey } from '../state.ts'
import type { Handler } from './handler.ts'

/** A chest opens or closes: `data` is how many look into it. */
export const blockEvent: Handler<'block_event'> = ({ position, type, data }, state) => {
  if (type !== 'change_state') return
  if (data) state.viewers.set(blockKey(position), data)
  else state.viewers.delete(blockKey(position))
}
