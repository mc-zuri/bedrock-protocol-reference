// How to craft an item from what the player has, with all that has to be crafted before it, and what is missing for it.
import { kindOfItem, type Ingredient, type Item } from '../protocol/items.ts'
import { ActionError } from '../errors.ts'
import { inSlot } from './draft.ts'
import { itemTest, type Match } from './inventory.ts'
import { added, Planner, type CraftStep, type MissingItem, type Point } from './planner.ts'
import { needsTable, type Recipe } from './recipes.ts'
import type { Globals } from './state.ts'

export type { CraftStep, ItemKind, MissingItem } from './planner.ts'

export interface CraftPlan {
  /** What is crafted, in this order; with what is missing, if that is so. */
  steps: CraftStep[]
  /** What the player has not, and can not craft. The plan can be done when it is empty. */
  missing: MissingItem[]
  /** How many it makes: a recipe may give more than was asked for. */
  count: number
  /** The grid of the inventory is too small for one of its steps. */
  needsTable: boolean
}

/** Something can not be crafted: `missing` is what the player needs for it. */
export class MissingItemsError extends ActionError {
  readonly missing: MissingItem[]

  constructor (what: string, missing: MissingItem[]) {
    super('not_possible', `Missing for ${what}: ${missing.map(({ name, count }) => `${count} ${name}`).join(', ')}`)
    this.missing = missing
  }
}

/** The recipes of a crafting table, or of the inventory, that make an item: the client's choice is the first. */
export function recipesFor ({ recipes }: Pick<Globals, 'recipes'>, match: Match, station = 'crafting_table'): Recipe[] {
  const test = itemTest(match)
  return recipes.filter(r => r.station === station && r.results[0] && test(r.results[0])).sort((a, b) => a.priority - b.priority)
}

/** Plans to craft so many of an item, besides those that the player has. Undefined when the server has no recipe for it. */
export function planCraft (globals: Globals, items: Item[], what: Match | Recipe, count = 1): CraftPlan | undefined {
  const targets = typeof what === 'object' && !(what instanceof RegExp) ? [what].filter(({ results }) => results.length) : recipesFor(globals, what)
  if (!targets.length) return undefined
  const piles = items.reduce(added, []), planner = new Planner(globals, targets, piles)
  const sorted = targets.map(recipe => ({ recipe, depth: planner.depthOf(recipe) })).sort((a, b) => a.depth === b.depth ? 0 : a.depth - b.depth)
  const goalsOf = ({ results: [result] }: Recipe): Ingredient[] => [{ type: 'item', name: result!.name, metadata: kindOfItem(inSlot(result!, globals.version)), count: 1 }]
  let point: Point = { piles, steps: [] }, made = 0
  while (made < count) {
    planner.tries = 0
    const next = sorted.filter(({ depth }) => depth < Infinity).flatMap(({ recipe }) => { const next = planner.make(recipe, point, goalsOf(recipe)); return next ? [{ next, recipe }] : [] })[0]
    if (!next) break
    point = next.next
    made += next.recipe.results[0]!.count
  }
  if (made < count) {
    planner.tries = 0
    const best = sorted.map(({ recipe }) => ({ recipe, share: planner.share(recipe, point, goalsOf(recipe)) })).sort((a, b) => b.share - a.share)[0]!.recipe
    for (; made < count; made += best.results[0]!.count) point = planner.make(best, point, goalsOf(best), true)!
  }
  return { steps: point.steps, missing: planner.named(), count: made, needsTable: point.steps.some(({ recipe }) => needsTable(recipe)) }
}
