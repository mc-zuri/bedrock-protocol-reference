// Crafting with the recipe book (the server takes the ingredients from the inventory) or in the grid.
import type { InventoryClient } from './client.ts'
import type { Draft, Place } from './inventory.ts'
import type { Ingredient, Item } from './items.ts'
import { matches, type Recipe } from './recipes.ts'

export interface CraftOptions {
  /** How often the recipe is made. */
  times?: number
  /** Puts the ingredients into the grid instead of using the recipe book. */
  grid?: boolean
}

interface Use { ingredient: Ingredient, item: Item, place: Place, count: number }

/** The stacks of the player that a recipe takes: for each ingredient, in its order. Undefined when something is missing. */
export function allocate (draft: Pick<Draft, 'own'>, recipe: Recipe, times: number): Use[][] | undefined {
  const left = new Map(draft.own(() => true).map(stack => [stack.place.slot, { ...stack, count: stack.item.count }]))
  const uses: Use[][] = []
  for (const ingredient of recipe.ingredients) {
    const taken: Use[] = []
    let need = ingredient.type === 'empty' ? 0 : ingredient.count * times
    for (const stack of left.values()) {
      if (need === 0) break
      if (stack.count === 0 || !matches(stack.item, ingredient)) continue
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

/** The recipes of a crafting table, or of the inventory, that make an item; the client's choice is the first. */
export function recipesFor (client: InventoryClient, name: string, station = 'crafting_table'): Recipe[] {
  return client.recipes.filter(r => r.station === station && r.results[0]?.name === name.replace(/^minecraft:/, '')).sort((a, b) => a.priority - b.priority)
}

/** Crafts an item by name, or a recipe. Recipes that are larger than 2 by 2 need an open crafting table. */
export async function craft (client: InventoryClient, what: string | Recipe, { times = 1, grid = false }: CraftOptions = {}): Promise<void> {
  const recipes = typeof what === 'string' ? recipesFor(client, what) : [what]
  const recipe = recipes.find(r => allocate(client.inventory, r, times))
  if (!recipe) throw new Error(recipes.length ? `The ingredients for ${typeof what === 'string' ? what : what.name} are missing` : `The server has no recipe for ${what}`)
  if (grid) return await craftInGrid(client, recipe, times)
  if (times > 1 && !client.version.repeats.has('craft_recipe_auto')) {
    for (let i = 0; i < times; i++) await craft(client, recipe)
    return
  }
  await client.request(draft => {
    const uses = allocate(draft, recipe, times)!
    // the items that are used, not the tag or alias of the recipe
    const ingredients = uses.filter(u => u.length).map(([{ ingredient, item }]): Ingredient => ({
      type: 'item', name: item.name, metadata: ingredient.type === 'item' ? ingredient.metadata : item.metadata, count: ingredient.count
    }))
    draft.craft({ type: 'craft_recipe_auto', recipe: recipe.id, times, ingredients }, recipe.results, times)
    for (const { place, count } of uses.flat()) draft.consume({ container: 'hotbar_and_inventory', slot: place.slot }, count)
    draft.output()
  })
}

async function craftInGrid (client: InventoryClient, recipe: Recipe, times: number): Promise<void> {
  const large = client.window?.type === 'workbench'
  const [first, size] = large ? [32, 3] : [28, 2]
  const width = recipe.width ?? size
  if (width > size || Math.ceil(recipe.ingredients.length / width) > size) throw new Error(`${recipe.name} needs a crafting table`)
  const cells: Place[] = []
  for (const [index, ingredient] of recipe.ingredients.entries()) {
    if (ingredient.type === 'empty') continue
    const cell = { container: 'crafting_input', slot: first + Math.floor(index / width) * size + index % width }
    cells.push(cell)
    let need = ingredient.count * times
    while (need > 0) {
      const [stack] = client.inventory.own(item => matches(item, ingredient))
      const count = Math.min(need, stack.item.count)
      await client.move(stack.place, cell, count)
      need -= count
    }
  }
  const each = client.version.repeats.has('craft_recipe') ? times : 1
  for (let done = 0; done < times; done += each) {
    await client.request(draft => {
      draft.craft({ type: 'craft_recipe', recipe: recipe.id, times: each }, recipe.results, each)
      for (const cell of cells) draft.consume(cell, each)
      draft.output()
    })
  }
}

/** Takes an item from the creative inventory. */
export async function takeCreative (client: InventoryClient, name: string, count = 1, to?: Place): Promise<void> {
  const entry = client.creative.find(({ item }) => item.name === name.replace(/^minecraft:/, ''))
  if (!entry) throw new Error(`The creative inventory has no ${name}`)
  await client.request(draft => draft.craft({ type: 'craft_creative', entry: entry.id, times: 1 }, [{ ...entry.item, count }]).output(to))
}
