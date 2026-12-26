import { setBlock } from '../state.ts'
import type { Handler } from './handler.ts'

/** Many blocks of one section, from 1.17.30: a fill, an explosion. */
export const updateSubchunkBlocks: Handler<'update_subchunk_blocks'> = ({ blocks, extra }, state) => {
  for (const { position, runtime_id: id } of blocks) setBlock(state, position, id)
  for (const { position, runtime_id: id } of extra) setBlock(state, position, id, 1)
}
