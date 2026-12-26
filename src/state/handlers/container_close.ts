import type { Handler } from './handler.ts'

export const containerClose: Handler<'container_close'> = (state) => {
  state.screen.window = undefined
  state.screen.enchantOptions = []
  state.inventory.clear('open')
}
