import { areaOf } from './areas.ts'
import type { Handler } from './handler.ts'

export const inventoryContent: Handler<'inventory_content'> = (packet, state, { items }) => {
  const id = packet.window_id ?? packet.inventory_id
  const area = areaOf(id, state)
  if (area) state.inventory.setAll(area, packet.input.map(item => items.read(item)))
  if (state.window && state.window.id === id) state.window.filled = true
}
