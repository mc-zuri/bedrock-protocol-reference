import { BlockLayer } from '../../protocol/enums.ts'
import type { Handler } from './handler.ts'
import { setBlock } from '../world.ts'

/** Many blocks of one section, from 1.17.30: a fill, an explosion. */
export const updateSubchunkBlocks: Handler<'update_subchunk_blocks'> = ({ world }, { blocks, extra }) => {
  for (const { position, runtime_id: id } of blocks) setBlock(world, position, id)
  for (const { position, runtime_id: id } of extra) setBlock(world, position, id, BlockLayer.Liquid)
}
