import { setBlock } from '../state.ts'
import type { Handler } from './handler.ts'

/** A block becomes an entity, or an entity a block: sand that falls and lands. */
export const updateBlockSynced: Handler<'update_block_synced'> = (packet, state) => {
  const position = packet.position ?? packet.coordinates
  if (!position) return
  setBlock(state, position, packet.block_runtime_id, packet.layer ?? packet.data_layer_id)
  // the id is unsigned here, and signed in add_entity
  state.falling.set(BigInt.asIntN(64, BigInt(packet.entity_unique_id)), { position, transition: packet.transition_type, runtimeId: packet.block_runtime_id })
}
