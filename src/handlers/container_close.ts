import type { Handler } from './handler.ts'

export const containerClose: Handler<'container_close'> = (_packet, state) => {
  state.window = undefined
  state.enchantOptions = []
  state.inventory.clear('open')
}
