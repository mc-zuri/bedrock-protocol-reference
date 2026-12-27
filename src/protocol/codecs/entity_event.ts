import { runtimeId } from './runtime-id.ts'
import type { Context, Item } from '../items.ts'
import type { PacketsOut } from '../packets.ts'

/** The player eats: the others see crumbs of the item. */
export const eating = (entityId: bigint, globals: Context, item: Item): PacketsOut['entity_event'] =>
  ({ runtime_entity_id: runtimeId(entityId, globals), event_id: 'eating_item', data: globals.items.networkId(item.name) << 16 | item.metadata })
