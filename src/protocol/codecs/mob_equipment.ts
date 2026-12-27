import { runtimeId } from './runtime-id.ts'
import type { HotbarSlot } from '../enums.ts'
import type { Context, Item } from '../items.ts'
import type { PacketsOut } from '../packets.ts'

export interface SelectSlotContext {
  readonly player: { readonly entityId: bigint }
  readonly inventory: { readonly at: (place: { container: 'hotbar' | 'offhand', slot: number }) => Item | undefined }
  readonly globals: Context
}

/** Takes a hotbar slot into the hand. */
export const selectSlot = (state: SelectSlotContext, slot: HotbarSlot): PacketsOut['mob_equipment'] => ({
  runtime_entity_id: runtimeId(state.player.entityId, state.globals),
  item: state.globals.items.writeHeld(state.inventory.at({ container: 'hotbar', slot }), 'select'),
  slot,
  selected_slot: slot,
  window_id: 'inventory',
  windows_id: 'inventory'
})

/** Says what is in the off hand. */
export const holdOffhand = (state: SelectSlotContext): PacketsOut['mob_equipment'] => ({
  runtime_entity_id: runtimeId(state.player.entityId, state.globals),
  item: state.globals.items.writeHeld(state.inventory.at({ container: 'offhand', slot: 1 }), 'select'),
  slot: 1,
  selected_slot: 0,
  window_id: 'offhand',
  windows_id: 'offhand'
})
