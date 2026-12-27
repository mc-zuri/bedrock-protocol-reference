import type { Handler } from './handler.ts'

export const containerClose: Handler<'container_close'> = (state, packet) => {
  if (state.screen.window && packet.window_id !== 'none' && packet.window_id !== -1 && state.screen.window.id !== packet.window_id) return
  state.screen.window = undefined
  state.screen.chosen = undefined
  state.screen.typed = undefined
  state.screen.enchantOptions = []
  state.screen.offers = []
  state.inventory.clear('open')
}
