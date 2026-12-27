import { toBlockLayer } from '../../protocol/enums.ts'
import type { Handler } from './handler.ts'
import { changeBlock } from '../world.ts'

/** One block. 1.16.201 has other names for its fields. */
export const updateBlock: Handler<'update_block'> = ({ world }, packet) => {
  const position = packet.position ?? packet.coordinates
  if (position) changeBlock(world, position, packet.block_runtime_id, toBlockLayer(packet.layer ?? packet.storage))
}
