import { areaOf } from './areas.ts'
import { WITHOUT_SLOTS } from '../../protocol/containers.ts'
import type { Handler } from './handler.ts'
import { slotKey } from '../inventory.ts'

const STONECUTTER_INPUT = 3

export const inventorySlot: Handler<'inventory_slot'> = (state, packet) => {
  const area = areaOf(packet.window_id, state), { window } = state.screen
  if (window && window.id === packet.window_id && packet.slot > 0 && WITHOUT_SLOTS.has(window.type)) state.inventory.mismatch = true
  if (packet.container?.container_id === 'dynamic') state.inventory.apply([[slotKey({ container: 'dynamic', slot: packet.slot, dynamicId: packet.container.dynamic_container_id ?? 0 }), state.globals.items.read(packet.item)]])
  // the only slot of its window
  else if (window?.type === 'stonecutter' && window.id === packet.window_id && packet.slot === 0) state.inventory.setSlot('ui', STONECUTTER_INPUT, state.globals.items.read(packet.item))
  else if (area) state.inventory.setSlot(area, packet.slot, state.globals.items.read(packet.item))
}
