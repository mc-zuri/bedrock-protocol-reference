import type { Handler } from './handler.ts'

export const containerSetData: Handler<'container_set_data'> = (packet, state) => {
  if (state.window && state.window.id === packet.window_id) state.window.data[packet.property] = packet.value
}
