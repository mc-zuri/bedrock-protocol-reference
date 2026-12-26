import { areaOf } from './areas.ts'
import type { Handler } from './handler.ts'

export const inventorySlot: Handler<'inventory_slot'> = (packet, state, { items }) => {
  const area = areaOf(packet.window_id, state)
  if (area) state.inventory.setSlot(area, packet.slot, items.read(packet.item))
}
