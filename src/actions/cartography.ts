import type { Build, To } from './action.ts'
import { CARTOGRAPHY } from './slots.ts'
import type { Item } from '../protocol/items.ts'
import type { Place } from '../state/inventory.ts'
import { recipeFor } from '../state/recipes.ts'

/** The recipe that locks a map: only the game knows what it makes. */
const LOCK = '5343c1ca-e434-2260-4b02-70ffebb1b78b'

/** Whether what lies in the cartography table makes a locked copy of a map. */
export const locksMap = (at: (place: Place) => Item | undefined): boolean => at(CARTOGRAPHY.input)?.name === 'filled_map' && at(CARTOGRAPHY.additional)?.name === 'glass_pane'

export const drawMap: Build<To & { name?: string }> = (draft, { name = '', to }) => {
  const used = [CARTOGRAPHY.input, CARTOGRAPHY.additional].filter(place => draft.at(place))
  const items = used.map(draft.need), locks = locksMap(draft.at), { recipes } = draft.state.globals
  const recipe = (locks && recipes.find(({ uuid }) => uuid === LOCK)) || recipeFor(draft.state, 'cartography_table', items)
  // the server gives the copy its id, and does not tell
  const results = locks ? [{ name: 'filled_map', count: 1 }] : recipe.results
  draft.names.push(name)
  draft.cause = 'cartography_text'
  draft.craft({ type: 'optional', recipe: recipe.id, name: 0 }, results, 1, 0)
  for (const place of used) draft.consume(place)
  draft.output(to)
}
