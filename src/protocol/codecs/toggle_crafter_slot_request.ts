import type { PacketsOut, Vec3 } from '../packets.ts'

export const toggleCrafterSlot = (position: Vec3, slot: number, disabled: boolean): PacketsOut['toggle_crafter_slot_request'] => ({ position, slot, disabled })
