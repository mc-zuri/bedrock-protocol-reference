import { areaOf } from './areas.ts'
import type { Handler } from './handler.ts'

export const inventoryContent: Handler<'inventory_content'> = (state, packet) => {
  const id = packet.window_id ?? packet.inventory_id
  const area = areaOf(id, state)
  if (area) state.inventory.setAll(area, packet.input.map(item => state.globals.items.read(item)))
  if (state.screen.window && state.screen.window.id === id) state.screen.window.filled = true
}
