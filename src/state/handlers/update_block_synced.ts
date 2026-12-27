import { toBlockLayer } from '../../protocol/enums.ts'
import type { Handler } from './handler.ts'
import { changeBlock } from '../world.ts'

/** A block becomes an entity, or an entity a block: sand that falls and lands. */
export const updateBlockSynced: Handler<'update_block_synced'> = ({ world }, packet) => {
  const position = packet.position ?? packet.coordinates
  if (!position) return
  changeBlock(world, position, packet.block_runtime_id, toBlockLayer(packet.layer ?? packet.data_layer_id))
  // the id is unsigned here, and signed in add_entity
  world.falling.set(BigInt.asIntN(64, BigInt(packet.entity_unique_id)), { position, transition: packet.transition_type, runtimeId: packet.block_runtime_id })
}
