import { blockKey } from '../state.ts'
import type { Handler } from './handler.ts'

export const updateBlock: Handler<'update_block'> = (packet, state) => {
  const position = packet.position ?? packet.coordinates
  if (position) state.blocks.set(blockKey(position), packet.block_runtime_id)
}
