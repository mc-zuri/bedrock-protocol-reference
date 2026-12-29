import { cellsOf } from '../actions/slots.ts'
import { isSameKind, type Item } from '../protocol/items.ts'
import type { Wait } from '../client/waiter.ts'
import { nameOfCraft } from '../client/recipes.ts'
import { ActionError } from '../errors.ts'
import { Screen } from './screen.ts'
import { MissingItemsError, type CraftStep } from '../state/craft-plan.ts'
import { cellsFor, recipeInGrid } from '../state/grid.ts'
import { itemTest, type Match, type Place, type Stack } from '../state/inventory.ts'
import { labelOf } from '../state/match.ts'
import type { Recipe } from '../state/recipes.ts'

export interface CraftOptions extends Wait {
  /** Puts the ingredients into the grid instead of using the recipe book. */
  grid?: boolean | undefined
}

/** A crafting table, or the player's own screen: its grid is 2 by 2. */
export class CraftingScreen extends Screen {
  /** The cells of its grid, row by row. */
  readonly slots = { grid: cellsOf(this.window.type) }

  /**
   * Crafts at least so many of an item, or of what a recipe makes, and before it all that it takes: planks and sticks for a pickaxe.
   * Gives how many it has made. When something is missing it does nothing, and the `MissingItemsError` says what.
   */
  craft (what: Match | Recipe, count = 1, { grid = false, ...limit }: CraftOptions = {}): Promise<number> {
    return this.inTurn(limit, async wait => {
      const { steps, missing, needsTable, count: made } = this.client.recipes.plan(what, count), name = nameOfCraft(what)
      if (missing.length) throw new MissingItemsError(`${count} ${name}`, missing)
      if (needsTable && this.window.type !== 'workbench') throw new ActionError('not_possible', `${name} needs a crafting table`)
      for (const step of steps) {
        if (grid) await this.makeInGrid(step, wait)
        else await this.act('craftFromBook', { recipe: step.recipe.id, times: step.times, uses: step.uses }, wait)
      }
      return made
    })
  }

  private async makeInGrid ({ recipe, times, uses }: CraftStep, wait: Wait): Promise<void> {
    const cells = cellsFor(this.client.state, recipe)!, kinds = uses.filter(use => use !== undefined), { items } = this.client.state.globals
    // as often as there is room for in the cells
    const most = Math.min(...cells.map(({ ingredient }, i) => Math.floor(items.stackSize(kinds[i]!.name) / ingredient.count)))
    for (let left = times; left > 0; left -= most) {
      const some = Math.min(left, most)
      for (const [i, { cell, ingredient }] of cells.entries()) await this.put(item => isSameKind(item, kinds[i]!), cell, ingredient.count * some, wait)
      await this.takeOut(recipe, some, wait)
    }
  }

  private async takeOut ({ id }: Recipe, times: number, wait: Wait, to?: Place): Promise<void> {
    const each = this.client.state.globals.version.repeats.has('craft_recipe') ? times : 1
    for (let done = 0; done < times; done += each) await this.act('craftFromGrid', { recipe: id, times: each, to }, wait)
  }

  // By hand: a cell is a number from 0, row by row

  get grid (): Array<Item | undefined> { return this.slots.grid.map(cell => this.at(cell)) }
  /** The recipe that the grid has the ingredients of. */
  get recipe (): Recipe | undefined { return recipeInGrid(this.client.state) }
  putCell (match: Match, cell: number, count = 1, limit?: Wait): Promise<number> { return this.put(match, this.cell(cell), count, limit) }
  takeCell (cell: number, count?: number, limit?: Wait): Promise<Stack> { return this.take(this.cell(cell), count, limit) }
  /** Takes what the grid makes, so many times. */
  takeResult ({ times = 1, ...limit }: Wait & { times?: number } = {}): Promise<Stack> {
    return this.inTurn(limit, wait => {
      const { recipe } = this
      if (!recipe) throw new ActionError('not_possible', 'What is in the grid makes nothing')
      return this.toEmpty(to => this.takeOut(recipe, times, wait, to))
    })
  }

  private cell (cell: number): Place {
    const place = this.slots.grid[cell]
    if (!place) throw new ActionError('not_possible', `The grid has the cells 0 to ${this.slots.grid.length - 1}, not ${cell}`)
    return place
  }

  /** Takes an item from the creative inventory. */
  async takeCreative (match: Match, count = 1, to?: Place, wait?: Wait): Promise<void> {
    const test = itemTest(match), entry = this.client.state.globals.creative.find(({ item }) => test(item))
    if (!entry) throw new ActionError('not_possible', `The creative inventory has no ${labelOf(match)}`)
    await this.act('createItem', { entry: entry.id, count, to }, wait)
  }
}
