import { runtimeId } from './runtime-id.ts'
import type { PacketsOut } from '../packets.ts'
import { own } from '../../state/inventory.ts'
import type { ClientState } from '../../state/state.ts'

/** Takes a hotbar slot into the hand. */
export const selectSlot = (state: ClientState, slot: number): PacketsOut['mob_equipment'] => ({
  runtime_entity_id: runtimeId(state.player.entityId, state.globals), item: state.globals.items.writeHeld(state.inventory.at(own(slot)), 'select'), slot, selected_slot: slot, window_id: 'inventory', windows_id: 'inventory'
})
