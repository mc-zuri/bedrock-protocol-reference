import { runtimeId } from './runtime-id.ts'
import type { Context, Item } from '../items.ts'
import type { PacketsOut } from '../packets.ts'

/** 1.16.201 takes the levels for the anvil itself. */
export const payLevels = (entityId: bigint, globals: Context, levels: number): PacketsOut['entity_event'] =>
  ({ runtime_entity_id: runtimeId(entityId, globals), event_id: 'player_add_xp_levels', data: -levels })

/** The player eats: the others see crumbs of the item. */
export const eating = (entityId: bigint, globals: Context, item: Item): PacketsOut['entity_event'] =>
  ({ runtime_entity_id: runtimeId(entityId, globals), event_id: 'eating_item', data: globals.items.networkId(item.name) << 16 | item.metadata })
