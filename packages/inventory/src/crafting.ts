// Crafting with the recipe book or in the grid, and the creative inventory.
import { allocate, cellAt, gridOf } from './actions/index.ts'
import type { InventoryClient } from './client.ts'
import type { Place } from './inventory.ts'
import { shortName } from './items.ts'
import { matches, type Recipe } from './recipes.ts'
import type { State } from './state.ts'

export interface CraftOptions {
  /** How often the recipe is made. */
  times?: number
  /** Puts the ingredients into the grid instead of using the recipe book. */
  grid?: boolean
}

/** The recipes of a crafting table, or of the inventory, that make an item; the client's choice is the first. */
export function recipesFor (state: State, name: string, station = 'crafting_table'): Recipe[] {
  return state.recipes.filter(r => r.station === station && r.results[0]?.name === shortName(name)).sort((a, b) => a.priority - b.priority)
}

/** Crafts an item by name, or a recipe. Recipes that are larger than 2 by 2 need an open crafting table. */
export async function craft (client: InventoryClient, what: string | Recipe, { times = 1, grid = false }: CraftOptions = {}): Promise<void> {
  const recipes = typeof what === 'string' ? recipesFor(client.state, what) : [what]
  const recipe = recipes.find(r => allocate(client.inventory.own(), r, times))
  if (!recipe) throw new Error(recipes.length ? `The ingredients for ${typeof what === 'string' ? what : what.name} are missing` : `The server has no recipe for ${String(what)}`)
  if (grid) await fillGrid(client, recipe, times)
  const each = !grid || client.context.version.repeats.has('craft_recipe') ? times : 1
  for (let done = 0; done < times; done += each) await client.act(grid ? 'craftFromGrid' : 'craftFromBook', { recipe: recipe.id, times: each })
}

async function fillGrid (client: InventoryClient, recipe: Recipe, times: number): Promise<void> {
  const { first, size } = gridOf(client.window?.type)
  const width = recipe.width ?? size
  if (width > size || Math.ceil(recipe.ingredients.length / width) > size) throw new Error(`${recipe.name} needs a crafting table`)
  for (const [index, ingredient] of recipe.ingredients.entries()) {
    const cell = cellAt(first + Math.floor(index / width) * size + index % width)
    let need = ingredient.type === 'empty' ? 0 : ingredient.count * times
    while (need > 0) {
      const [stack] = client.inventory.own(item => matches(item, ingredient))
      if (!stack) throw new Error(`The ingredients for ${recipe.name} are missing`)
      const count = Math.min(need, stack.item.count)
      await client.move(stack.place, cell, count)
      need -= count
    }
  }
}

/** Takes an item from the creative inventory. */
export async function takeCreative (client: InventoryClient, name: string, count = 1, to?: Place): Promise<void> {
  const entry = client.state.creative.find(({ item }) => item.name === shortName(name))
  if (!entry) throw new Error(`The creative inventory has no ${name}`)
  await client.act('createItem', { entry: entry.id, count, to })
}
