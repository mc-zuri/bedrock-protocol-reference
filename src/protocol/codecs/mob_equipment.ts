import { runtimeId } from './runtime-id.ts'
import type { HotbarSlot } from '../enums.ts'
import type { Context, Item } from '../items.ts'
import type { PacketsOut } from '../packets.ts'

export interface SelectSlotContext {
  readonly player: { readonly entityId: bigint }
  readonly inventory: { readonly at: (place: { container: 'hotbar', slot: HotbarSlot }) => Item | undefined }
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
