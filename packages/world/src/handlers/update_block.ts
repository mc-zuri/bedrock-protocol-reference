import { setBlock } from '../state.ts'
import type { Handler } from './handler.ts'

/** One block. 1.16.201 has other names for its fields. */
export const updateBlock: Handler<'update_block'> = (packet, state) => {
  const position = packet.position ?? packet.coordinates
  if (position) setBlock(state, position, packet.block_runtime_id, packet.layer ?? packet.storage)
}
