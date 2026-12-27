import type { Handler } from './handler.ts'
import { loadItemTags } from './item_component.ts'

/** From 1.21.60 the items and their component item tags come here, not in start_game / item_component. */
export const itemRegistry: Handler<'item_registry'> = ({ globals }, { itemstates }) => {
  globals.items.register(itemstates)
  loadItemTags(globals.itemTags, itemstates)
}
