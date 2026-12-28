// Which of the recipes for the same item the recipe book of the client takes.
import type { Recipe } from './recipes.ts'
import type { Globals } from './state.ts'

/** The lowest bits of the FNV-1a hash of a name: they say in which bucket it is. */
const hashOf = (name: string): number => Buffer.from(name).reduce((hash, byte) => Math.imul(hash ^ byte, 0x1b3), 0x84222325 | 0)

/**
 * The order in which the client goes through the recipes for one item, from the order in which it got them. It keeps them by their names
 * in an unordered_map of Microsoft's library: a list in which those of a bucket are together, the last that came first. It starts with 8
 * buckets, and has 8 times as many when there would be more recipes than buckets: so up to 512, and no item has that many recipes.
 */
function bookOrder (recipes: readonly Recipe[]): Recipe[] {
  let list: Array<{ recipe: Recipe, hash: number }> = [], buckets = 8
  const put = (to: typeof list, one: typeof list[number]) => {
    const at = to.findIndex(({ hash }) => ((hash ^ one.hash) & (buckets - 1)) === 0)
    to.splice(at < 0 ? to.length : at, 0, one)
  }
  const names = new Set<string>()
  for (const recipe of recipes) {
    const name = recipe.fullName ?? recipe.name
    if (names.has(name)) continue
    names.add(name)
    if (names.size > buckets) {
      buckets *= 8
      const before = list
      list = []
      for (const one of before) put(list, one)
    }
    put(list, { recipe, hash: hashOf(name) })
  }
  return list.map(({ recipe }) => recipe)
}

/** Whether the player has found a recipe: the book does not take the others. */
export const isUnlocked = ({ unlocked, rules }: Pick<Globals, 'unlocked' | 'rules'>, { name, fullName = name }: Recipe): boolean =>
  !unlocked || rules.get('recipesunlock') === false || unlocked.has(fullName)

/**
 * Of all recipes for an item, the one that the recipe book takes among those that `can` be made: with the lowest priority number, and of
 * equals the first in the client's order. Before 1.26.40 that is the last that the server has sent.
 */
export function bookChoice (globals: Globals, recipes: readonly Recipe[], can: (recipe: Recipe) => boolean): Recipe | undefined {
  const ordered = globals.version.protocol < 2168 ? [...recipes].reverse() : bookOrder(recipes)
  return ordered.filter(recipe => isUnlocked(globals, recipe) && can(recipe)).reduce<Recipe | undefined>((a, b) => a && a.priority <= b.priority ? a : b, undefined)
}
