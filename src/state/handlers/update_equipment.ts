import type { Handler } from './handler.ts'
import { windowTypeOf } from './window-type.ts'

/** Opens a horse's screen. */
export const updateEquipment: Handler<'update_equipment'> = (state, packet) => {
  state.screen.window = { id: packet.window_id, type: windowTypeOf(packet.window_type), entityId: packet.entity_id, data: {}, filled: false }
}
