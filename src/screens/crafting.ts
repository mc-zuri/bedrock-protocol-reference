import { allocate } from '../actions/craft.ts'
import { cellAt, cellsOf, gridOf } from '../actions/slots.ts'
import { shortName } from '../protocol/items.ts'
import type { Wait } from '../client/waiter.ts'
import { ActionError } from '../errors.ts'
import { Screen } from './screen.ts'
import { itemTest, type Match, type Place } from '../state/inventory.ts'
import { labelOf } from '../state/match.ts'
import { matches, type Recipe } from '../state/recipes.ts'
import type { ClientState } from '../state/state.ts'

export interface CraftOptions extends Wait {
  /** How often the recipe is made. */
  times?: number
  /** Puts the ingredients into the grid instead of using the recipe book. */
  grid?: boolean
}

/** The recipes of a crafting table, or of the inventory, that make an item; the client's choice is the first. */
export function recipesFor (state: ClientState, name: string, station = 'crafting_table'): Recipe[] {
  return state.globals.recipes.filter(r => r.station === station && r.results[0]?.name === shortName(name)).sort((a, b) => a.priority - b.priority)
}

/** A crafting table, or the player's own screen: its grid is 2 by 2. */
export class CraftingScreen extends Screen {
  /** The cells of its grid, row by row. */
  readonly slots = { grid: cellsOf(this.window.type) }

  /** Crafts an item by name, or a recipe: from the recipe book, or in the grid. */
  craft (what: string | Recipe, { times = 1, grid = false, ...limit }: CraftOptions = {}): Promise<void> { return this.inTurn(limit, wait => this.make(what, times, grid, wait)) }

  private async make (what: string | Recipe, times: number, grid: boolean, wait: Wait): Promise<void> {
    const { state } = this.client
    const recipes = typeof what === 'string' ? recipesFor(state, what) : [what]
    const recipe = recipes.find(r => allocate(state.inventory.own(), r, times))
    const label = typeof what === 'string' ? what : what.name
    if (!recipe) throw new ActionError('not_possible', recipes.length ? `The ingredients for ${label} are missing` : `The server has no recipe for ${label}`)
    if (grid) await this.fillGrid(recipe, times, wait)
    const each = !grid || state.globals.version.repeats.has('craft_recipe') ? times : 1
    for (let done = 0; done < times; done += each) await this.act(grid ? 'craftFromGrid' : 'craftFromBook', { recipe: recipe.id, times: each }, wait)
  }

  private async fillGrid (recipe: Recipe, times: number, wait: Wait): Promise<void> {
    const { state } = this.client, { first, size } = gridOf(this.window.type)
    const width = recipe.width ?? size
    if (width > size || Math.ceil(recipe.ingredients.length / width) > size) throw new ActionError('not_possible', `${recipe.name} needs a crafting table`)
    for (const [index, ingredient] of recipe.ingredients.entries()) {
      const cell = cellAt(first + Math.floor(index / width) * size + index % width)
      let need = ingredient.type === 'empty' ? 0 : ingredient.count * times
      while (need > 0) {
        const [stack] = state.inventory.own(item => matches(item, ingredient))
        if (!stack) throw new ActionError('not_possible', `The ingredients for ${recipe.name} are missing`)
        const count = Math.min(need, stack.item.count)
        await this.move(stack.place, cell, count, wait)
        need -= count
      }
    }
  }

  /** Takes an item from the creative inventory. */
  async takeCreative (match: Match, count = 1, to?: Place, wait?: Wait): Promise<void> {
    const test = itemTest(match), entry = this.client.state.globals.creative.find(({ item }) => test(item))
    if (!entry) throw new ActionError('not_possible', `The creative inventory has no ${labelOf(match)}`)
    await this.act('createItem', { entry: entry.id, count, to }, wait)
  }
}
