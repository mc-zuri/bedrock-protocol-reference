import { recipeOf } from '../recipes.ts'
import type { Build, To } from './action.ts'
import { STONECUTTER } from './slots.ts'

export const cutStone: Build<To & { recipe: number, times?: number }> = (draft, { recipe: id, times = 1, to }) => {
  const { protocol } = draft.context.version
  // before 1.17.40 the client does not say which recipe; from 1.18.30 it leaves the result to the server
  draft.craft(protocol >= 475 ? { type: 'craft_recipe', recipe: id, times } : { type: 'non_implemented' }, recipeOf(draft.state, id).results, times, protocol < 503 ? 1 : 0)
    .consume(STONECUTTER.input, times).output(to)
}
