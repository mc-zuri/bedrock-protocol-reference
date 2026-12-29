import { cellsOf } from '../actions/slots.ts'
import type { Wait } from '../client/waiter.ts'
import { nameOfCraft } from '../client/recipes.ts'
import { ActionError } from '../errors.ts'
import { toggleCrafterSlot } from '../protocol/codecs/toggle_crafter_slot_request.ts'
import type { Item } from '../protocol/items.ts'
import { crafterAt } from '../state/crafter.ts'
import { cellsFor, recipeInGrid } from '../state/grid.ts'
import type { Match, Place, Stack } from '../state/inventory.ts'
import { matches, type Recipe } from '../state/recipes.ts'
import { ContainerScreen } from './container.ts'

/** A crafter: with each redstone pulse it crafts what is in its 9 cells once, and throws out what it has made. */
export class CrafterScreen extends ContainerScreen {
  /** The cells of its grid, row by row. */
  readonly slots = { grid: cellsOf('crafter') }

  get grid (): Array<Item | undefined> { return this.slots.grid.map(cell => this.at(cell)) }
  /** The recipe that the grid has the ingredients of. */
  get recipe (): Recipe | undefined { return recipeInGrid(this.client.state) }
  /** The cells that take no items, not from a hopper either. */
  get shut (): number[] { return this.block.shut }

  private get block () { return crafterAt(this.client.state.world, this.window.position) }

  /** Shuts an empty cell, a number from 0, or opens it again with `false`. */
  shutCell (cell: number, shut = true, limit: Wait = {}): Promise<void> {
    return this.inTurn(limit, wait => this.toggle(cell, shut, wait))
  }

  putCell (match: Match, cell: number, count = 1, limit?: Wait): Promise<number> { return this.put(match, this.cell(cell), count, limit) }
  takeCell (cell: number, count?: number, limit?: Wait): Promise<Stack> { return this.take(this.cell(cell), count, limit) }

  /**
   * Puts in what it takes to craft an item or a recipe so many times, and gives the recipe. The cells that it leaves empty are shut, so that
   * a hopper fills only the others; not with `shut: false`.
   */
  lay (what: Match | Recipe, times = 1, { shut = true, ...limit }: Wait & { shut?: boolean } = {}): Promise<Recipe> {
    return this.inTurn(limit, async wait => {
      const { client, client: { state, state: { globals: { itemTags } } } } = this, name = nameOfCraft(what)
      if (this.grid.some(Boolean)) throw new ActionError('not_possible', 'There is something in the crafter already')
      const recipes = typeof what === 'object' && 'ingredients' in what ? [what] : client.recipes.for(what)
      // each needs items of one kind for a cell, that no other cell has taken
      const layouts = recipes.map(recipe => ({ recipe, cells: cellsFor(state, recipe) ?? [] })).filter(({ cells }) => cells.length)
      if (!layouts.length) throw new ActionError('not_possible', `There is no recipe for ${name} that fits into a crafter`)
      const left = () => new Map(client.inventory.items().map(({ item }) => [item, item.count]))
      const chosen = layouts.flatMap(({ recipe, cells }) => {
        const has = left(), taken = cells.map(({ cell, ingredient }) => {
          const count = ingredient.count * times, item = [...has].find(([item, some]) => some >= count && matches(item, ingredient, itemTags))?.[0]
          if (item) has.set(item, has.get(item)! - count)
          return { cell, count, item }
        })
        return taken.every(one => one.item) ? [{ recipe, taken }] : []
      })[0]
      if (!chosen) throw new ActionError('not_possible', `The player has not what ${times} ${name} takes, in stacks that are large enough`)
      const used = new Set(chosen.taken.map(({ cell }) => cell.slot))
      for (const cell of this.shut) if (used.has(cell)) await this.toggle(cell, false, wait)
      for (const { cell, count, item } of chosen.taken) await this.put(({ name, metadata }) => name === item!.name && metadata === item!.metadata, cell, count, wait)
      if (shut) for (const { slot } of this.slots.grid) if (!used.has(slot)) await this.toggle(slot, true, wait)
      return chosen.recipe
    })
  }

  /** Waits until it crafts the next time, and gives what it has thrown out: undefined when that is of no recipe that the client knows. */
  async crafted (limit: Wait = {}): Promise<Item | undefined> {
    const { client } = this
    let made: Recipe | undefined, idle = false
    await client.until(() => {
      const { crafts } = this.block
      if (crafts) return idle
      idle = true
      made = this.recipe ?? made
      return false
    }, 'the crafter to craft', limit)
    return made?.results[0]
  }

  /** A shut cell takes nothing. */
  protected override places (): Place[] {
    const { shut } = this
    return this.slots.grid.filter(({ slot }) => !shut.includes(slot))
  }

  private async toggle (number: number, shut: boolean, wait: Wait): Promise<void> {
    const cell = this.cell(number)
    if (this.shut.includes(number) === shut) return
    if (this.at(cell)) throw new ActionError('not_possible', `There is something in cell ${number}`)
    this.client.send('toggle_crafter_slot_request', toggleCrafterSlot(this.window.position!, number, shut))
    await this.client.until(() => this.shut.includes(number) === shut, `cell ${number} to be ${shut ? 'shut' : 'open'}`, wait)
  }

  private cell (cell: number): Place {
    const place = this.slots.grid[cell]
    if (!place) throw new ActionError('not_possible', `The grid has the cells 0 to 8, not ${cell}`)
    return place
  }
}
