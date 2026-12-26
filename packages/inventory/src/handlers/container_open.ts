import type { Handler } from './handler.ts'
import { windowTypeOf } from './window-type.ts'

export const containerOpen: Handler<'container_open'> = (packet, state) => {
  const entityId = packet.runtime_entity_id
  state.inventory.clear('open') // the server can open another screen without closing the last one
  state.window = { id: packet.window_id, type: windowTypeOf(packet.window_type), position: packet.coordinates, ...(entityId > 0n && { entityId }), data: {}, filled: false }
}
