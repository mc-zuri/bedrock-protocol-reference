import { ActionError } from '../errors.ts'
import type { Build, To } from './action.ts'
import { worn } from './result.ts'
import { cellsOf } from './slots.ts'
import { isSameKind, type Ingredient, type Item } from '../protocol/items.ts'
import { root } from '../protocol/nbt.ts'
import type { CraftStep } from '../state/craft-plan.ts'
import type { Draft } from '../state/draft.ts'
import { OFFHAND, type Place, type Stack } from '../state/inventory.ts'
import { matches, recipeOf, type Recipe } from '../state/recipes.ts'

interface Use { ingredient: Ingredient, item: Item, place: Place, count: number }

/** The stacks that a recipe takes: for each ingredient, in its order, of the kind in `kinds` if they are given. Undefined when something is missing. */
export function allocate (stacks: Stack[], recipe: Recipe, times: number, kinds?: CraftStep['uses']): Use[][] | undefined {
  const left = stacks.map(({ place, item }) => ({ place, item, count: item.count }))
  const uses: Use[][] = []
  for (const [i, ingredient] of recipe.ingredients.entries()) {
    const kind = kinds?.[i], fits = (item: Item) => kind ? isSameKind(item, kind) : matches(item, ingredient)
    const taken: Use[] = []
    let need = ingredient.type === 'empty' ? 0 : ingredient.count * times
    for (const stack of left) {
      if (need === 0) break
      if (stack.count === 0 || !fits(stack.item)) continue
      const count = Math.min(need, stack.count)
      stack.count -= count
      need -= count
      taken.push({ ingredient, item: stack.item, place: stack.place, count })
    }
    if (need > 0) return undefined
    uses.push(taken)
  }
  return uses
}

/** As the recipe book does: the server takes the ingredients from the inventory. From 1.21.42 at the latest it refuses two kinds of planks for one ingredient: `uses` has the kind of each. */
export const craftFromBook: Build<To & { recipe: number, times?: number, uses?: CraftStep['uses'] | undefined }> = (draft, { recipe: id, times = 1, uses: kinds, to }) => {
  const recipe = recipeOf(draft.state, id)
  const uses = allocate(draft.own(), recipe, times, kinds)
  if (!uses) throw new ActionError('not_possible', `The ingredients for ${recipe.name} are missing`)
  // the items that are used, not the tag or alias of the recipe
  const metadataOf = ({ ingredient, item }: Use) => ingredient.type === 'item' ? ingredient.metadata : draft.state.globals.version.ingredientForm === 'name' ? item.metadata : undefined
  const ingredients = uses.flatMap(([use]): Ingredient[] => use
    ? [{ type: 'item', name: use.item.name, metadata: metadataOf(use), count: use.ingredient.count }]
    : [])
  const { items, version: { protocol } } = draft.state.globals
  draft.craft({ type: 'craft_recipe_auto', recipe: id, times, ingredients }, resultsOf(recipe, uses.flat().map(use => use.item)), times, times)
  // 1.19.0 and 1.19.10: a tool out of the book is worn by 0, as one out of the grid
  if (protocol >= 527 && protocol < 544) draft.become(item => worn(item, items))
  for (const { place, count } of uses.flat()) draft.consume({ container: 'hotbar_and_inventory', slot: place.slot }, count)
  draft.output(to, { lastFirst: true })
}

const FIREWORK = /^firework(s|_rocket)$/

/**
 * Takes the result of what is in the crafting grid. Of a recipe whose result only the game knows (kind `multi`), `like` is the
 * one that makes the same: the vanilla client goes on with such a recipe after the first request for fireworks, for example.
 */
export const craftFromGrid: Build<To & { recipe: number, like?: number | undefined, times?: number }> = (draft, { recipe: id, like, times = 1, to }) => {
  const cells = filledCells(draft)
  const { items, version } = draft.state.globals
  const results = resultsOf(recipeOf(draft.state, like ?? id), cells.map(draft.need)).map(item => worn(item, items))
    .map(item => like !== undefined && item.name === 'decorated_pot' && !item.nbt ? { ...item, nbt: root({}) } : item)
  draft.craft({ type: 'craft_recipe', recipe: id, times }, results, times)
  for (const cell of cells) draft.consume(cell, times)
  // from 1.18.30 fireworks go into the offhand
  draft.output(to, { spare: cells, first: version.protocol >= 503 && FIREWORK.test(results[0]?.name ?? '') ? OFFHAND : undefined })
}

/** A bundle or a shulker box that is dyed keeps what it has. */
function resultsOf ({ kind, results }: Recipe, used: Item[]): Item[] {
  const nbt = kind === 'shulker_box' ? used.find(item => /(bundle|shulker_box)$/.test(item.name))?.nbt : undefined
  return nbt ? results.map(item => ({ ...item, nbt })) : results
}

const filledCells = (draft: Draft): Place[] => cellsOf(draft.state.screen.window?.type).filter(cell => draft.at(cell))
