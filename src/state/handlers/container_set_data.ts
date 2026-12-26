import type { Handler } from './handler.ts'

export const containerSetData: Handler<'container_set_data'> = (state, packet) => {
  if (state.screen.window && state.screen.window.id === packet.window_id) state.screen.window.data[packet.property] = packet.value
}
