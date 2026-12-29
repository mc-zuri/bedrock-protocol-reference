import type { Handler } from './handler.ts'
import { windowTypeOf } from './window-type.ts'
import { openedEntity } from '../unique-id.ts'

export const containerOpen: Handler<'container_open'> = (state, packet) => {
  state.inventory.clear('open') // the server can open another screen without closing the last one
  state.screen.chosen = undefined
  state.screen.typed = undefined
  state.screen.enchantOptions = []
  state.screen.offers = []
  state.screen.window = { id: packet.window_id, type: windowTypeOf(packet.window_type), position: packet.coordinates, ...openedEntity(state, packet.runtime_entity_id), data: {}, filled: false }
}
