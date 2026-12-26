import type { Handler } from './handler.ts'
import { blockKey } from '../world.ts'

/** A chest opens or closes: `data` is how many look into it. */
export const blockEvent: Handler<'block_event'> = ({ world }, { position, type, data }) => {
  if (type !== 'change_state') return
  if (data) world.viewers.set(blockKey(position), data)
  else world.viewers.delete(blockKey(position))
}
