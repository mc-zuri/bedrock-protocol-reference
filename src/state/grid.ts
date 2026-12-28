// What is in the crafting grid, and what it makes.
import { cellAt, gridOf } from '../actions/slots.ts'
import type { Item, Ingredient } from '../protocol/items.ts'
import type { Place } from './inventory.ts'
import type { ClientState } from './state.ts'
import { matches, type Recipe } from './recipes.ts'

type Row = Array<Item | undefined>

/** The rows and columns between the first and the last that have something. */
function filled ({ inventory, screen }: ClientState): Row[] {
  const { first, size } = gridOf(screen.window?.type), numbers = Array.from({ length: size }, (_, i) => i)
  const rows = numbers.map(y => numbers.map(x => inventory.at(cellAt(first + y * size + x))))
  const lines = numbers.filter(y => rows[y]?.some(Boolean)), columns = numbers.filter(x => rows.some(row => row[x]))
  const between = <T>(all: T[], used: number[]) => all.slice(Math.min(...used), Math.max(...used) + 1)
  return between(rows, lines).map(row => between(row, columns))
}

/** The cell of the open grid for each ingredient of a recipe that is not empty, or undefined when it does not fit. */
export function cellsFor ({ screen }: ClientState, { ingredients, width, height }: Recipe): Array<{ cell: Place, ingredient: Ingredient }> | undefined {
  const { first, size } = gridOf(screen.window?.type)
  if (width && height ? width > size || height > size : ingredients.length > size * size) return undefined
  return ingredients.flatMap((ingredient, i) => ingredient.type === 'empty' ? [] : [{ cell: cellAt(first + (width ? Math.floor(i / width) * size + i % width : i)), ingredient }])
}

/** The recipe that the grid has the ingredients of, and nothing else: the one with the lowest priority number, and of equals the one that the recipe book has `laid` there, or the first. */
export function recipeInGrid (state: ClientState, laid?: number): Recipe | undefined {
  const { recipes, itemTags } = state.globals, rows = filled(state), items = rows.flat().filter(item => item !== undefined)
  const fits = (item: Item | undefined, ingredient: Ingredient | undefined) => !ingredient || ingredient.type === 'empty' ? !item : item !== undefined && matches(item, ingredient, itemTags)
  const shaped = (all: Row[], { ingredients, width = 0, height }: Recipe) => all.length === height && all[0]?.length === width &&
    all.every((row, y) => row.every((item, x) => fits(item, ingredients[y * width + x])))
  const shapeless = ({ ingredients }: Recipe) => {
    const left = [...items]
    return ingredients.length === items.length && ingredients.every(ingredient => {
      const at = left.findIndex(item => fits(item, ingredient))
      return at >= 0 && left.splice(at, 1).length > 0
    })
  }
  if (!items.length) return undefined
  const made = recipes.filter(recipe => recipe.station === 'crafting_table' && recipe.results.length > 0 &&
    (recipe.width ? shaped(rows, recipe) || shaped(rows.map(row => [...row].reverse()), recipe) : shapeless(recipe)))
  const lowest = Math.min(...made.map(({ priority }) => priority)), equal = made.filter(({ priority }) => priority === lowest)
  return equal.find(({ id }) => id === laid) ?? equal[0]
}

/** The one that the recipe book takes: with the lowest priority number, and of equals the last. */
export const best = (recipes: Recipe[]): Recipe | undefined => recipes.reduce<Recipe | undefined>((a, b) => a && a.priority < b.priority ? a : b, undefined)
