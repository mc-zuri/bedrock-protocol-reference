import { own } from '../inventory.ts'
import type { PacketsOut } from '@bedrock-reference/core'
import type { Context, State } from '../state.ts'
import { runtimeId } from './runtime-id.ts'

/** Takes a hotbar slot into the hand. */
export const selectSlot = (state: State, context: Context, slot: number): PacketsOut['mob_equipment'] => ({
  runtime_entity_id: runtimeId(state.entityId, context), item: context.items.writeHeld(state.inventory.at(own(slot)), 'select'), slot, selected_slot: slot, window_id: 'inventory', windows_id: 'inventory'
})
