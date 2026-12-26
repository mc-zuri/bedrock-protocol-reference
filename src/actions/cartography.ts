import type { Build, To } from './action.ts'
import { CARTOGRAPHY } from './slots.ts'
import { recipeFor } from '../state/recipes.ts'

export const drawMap: Build<To & { name?: string }> = (draft, { name = '', to }) => {
  const used = [CARTOGRAPHY.input, CARTOGRAPHY.additional].filter(place => draft.at(place))
  const recipe = recipeFor(draft.state, 'cartography_table', used.map(draft.need))
  draft.names.push(name)
  draft.cause = 'cartography_text'
  draft.craft({ type: 'optional', recipe: recipe.id, name: 0 }, recipe.results, 1, 0)
  for (const place of used) draft.consume(place)
  draft.output(to)
}
