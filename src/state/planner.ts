// Finds the way from what there is to an ingredient: which recipes, in which order. What it is for is in craft-plan.ts.
import { isSameKind, shortName, type Ingredient, type Item } from '../protocol/items.ts'
import { inSlot } from './draft.ts'
import { hasItemTag } from './item-tags.ts'
import { matches, type Recipe } from './recipes.ts'
import type { Globals } from './state.ts'

/** One of the items of a name. */
export type ItemKind = Pick<Item, 'name' | 'metadata' | 'variant'>

export interface CraftStep {
  recipe: Recipe
  times: number
  /** The item for each ingredient of the recipe: only one kind, or the server refuses it. Undefined for an empty cell, and for what is missing. */
  uses: Array<ItemKind | undefined>
}

export interface MissingItem {
  /** Of the item, or of the tag that the recipe asks for: planks. */
  name: string
  count: number
  /** The names of the items that will do. */
  items: string[]
}

export interface Pile { item: ItemKind, count: number }
/** What there is at one point of the plan, and what was done until then. It is never changed. */
export interface Point { piles: Pile[], steps: CraftStep[] }

/** The recipes that are tried for one craft before it gives up: what has a way takes some tens, but all wool can be made of all other wool. */
const TRIES = 1000
const GRID = new Set(['shaped', 'shapeless'])

const keyOf = (ingredient: Ingredient): string => JSON.stringify({ ...ingredient, count: 0 })
const isFilled = ({ type }: Ingredient): boolean => type !== 'empty'

const isSame = (a: ItemKind | undefined, b: ItemKind | undefined): boolean => a && b ? isSameKind(a, b) : a === b

/** The piles with an item more. */
export const added = (piles: Pile[], { name, metadata, variant, count }: Item): Pile[] => {
  const item = { name, metadata, ...(variant !== undefined && { variant }) }, has = piles.find(pile => isSameKind(pile.item, item))
  return has ? piles.map(pile => pile === has ? { ...pile, count: pile.count + count } : pile) : [...piles, { item, count }]
}

export class Planner {
  private readonly globals: Globals
  private readonly recipes: Recipe[]
  private readonly makers = new Map<string, Recipe[]>()
  /** In how many steps an ingredient can be had, by `keyOf`: the ones that can not are not in it. */
  private readonly depths = new Map<string, number>()
  /** Since the craft that it is at was begun. */
  tries = 0
  readonly missing = new Map<string, { ingredient: Ingredient, count: number }>()

  constructor (globals: Globals, targets: Recipe[], piles: Pile[]) {
    this.globals = globals
    this.recipes = globals.recipes.filter(({ station, kind, results }) => station === 'crafting_table' && GRID.has(kind) && results[0]).sort((a, b) => a.priority - b.priority)
    this.measure(targets, piles)
  }

  private fits (item: ItemKind, ingredient: Ingredient): boolean { return matches(item, ingredient, this.globals.itemTags) }
  private results ({ results }: Recipe): Item[] { return results.map(result => inSlot(result, this.globals.version)) }
  private made (recipe: Recipe): Item { return this.results(recipe)[0]! }

  /** The recipes whose result is an ingredient. */
  private makersOf (ingredient: Ingredient): Recipe[] {
    const key = keyOf(ingredient), makers = this.makers.get(key) ?? this.recipes.filter(recipe => this.fits(this.made(recipe), ingredient))
    this.makers.set(key, makers)
    return makers
  }

  /** Finds all that the targets may need, and from what there is, step by step, what can be had. */
  private measure (targets: Recipe[], piles: Pile[]): void {
    const needed = new Map<string, Ingredient>(), open = targets.flatMap(({ ingredients }) => ingredients)
    for (let next = open.pop(); next; next = open.pop()) {
      if (!isFilled(next) || needed.has(keyOf(next))) continue
      needed.set(keyOf(next), next)
      open.push(...this.makersOf(next).flatMap(({ ingredients }) => ingredients))
    }
    for (const [key, ingredient] of needed) if (piles.some(({ item }) => this.fits(item, ingredient))) this.depths.set(key, 0)
    for (let depth = 1, more = true; more; depth++) {
      const found = [...needed].filter(([key, ingredient]) => !this.depths.has(key) && this.makersOf(ingredient).some(recipe => this.depthOf(recipe) < Infinity))
      for (const [key] of found) this.depths.set(key, depth)
      more = found.length > 0
    }
  }

  depthOf ({ ingredients }: Recipe): number { return Math.max(0, ...ingredients.filter(isFilled).map(ingredient => this.depths.get(keyOf(ingredient)) ?? Infinity)) }

  /** What is wanted stays where it is: red wool is not made of red wool. */
  private take ({ piles, steps }: Point, ingredient: Ingredient, [target]: Ingredient[]): { point: Point, item: ItemKind } | undefined {
    const pile = piles.find(({ item, count }) => count >= ingredient.count && this.fits(item, ingredient) && !this.fits(item, target!))
    return pile && { item: pile.item, point: { steps, piles: piles.map(one => one === pile ? { ...one, count: one.count - ingredient.count } : one) } }
  }

  /** Whether an ingredient is itself what is to be made: then it leads nowhere. */
  private isCircle (ingredient: Ingredient, goals: Ingredient[]): boolean {
    return goals.some(goal => keyOf(goal) === keyOf(ingredient) || (ingredient.type === 'item' && this.fits({ name: ingredient.name, metadata: ingredient.metadata ?? 0 }, goal) &&
      // any planks are more than oak planks
      (ingredient.metadata !== undefined || goal.type !== 'item' || goal.metadata === undefined)))
  }

  /** Whether the ingredients of a recipe are made of its result, as nuggets of an ingot: then the result is what is missing. */
  private goesBack ({ ingredients }: Recipe, result: Ingredient): boolean {
    return ingredients.some(one => this.makersOf(one).some(maker => maker.ingredients.some(part => this.isCircle(part, [result]))))
  }

  /** Makes a recipe once, with all that has to be made before it. `goals` are what it is made for, from the target on. When it `lacks` something that is noted, and without that there is no way. */
  make (recipe: Recipe, from: Point, goals: Ingredient[], lacks = false): Point | undefined {
    if (++this.tries > TRIES && !lacks) return undefined
    const uses: Array<ItemKind | undefined> = recipe.ingredients.map(() => undefined), open: Array<[number, Ingredient]> = []
    let point = from
    // what is there first, so that nothing else is made of it
    for (const [i, ingredient] of recipe.ingredients.entries()) {
      if (!isFilled(ingredient)) continue
      const taken = this.take(point, ingredient, goals)
      if (taken) { point = taken.point; uses[i] = taken.item } else open.push([i, ingredient])
    }
    for (const [i, ingredient] of open) {
      const got = this.get(ingredient, point, goals, lacks)
      if (!got) return undefined
      point = got.point
      uses[i] = got.item
    }
    return { piles: this.results(recipe).reduce(added, point.piles), steps: this.joined(point.steps, { recipe, times: 1, uses }) }
  }

  /** Does a step together with an earlier one that is the same, if nothing in between makes what it takes: up to a stack, as there may be no room for more. */
  private joined (steps: CraftStep[], step: CraftStep): CraftStep[] {
    const { name, count } = this.made(step.recipe), most = Math.max(1, Math.floor(this.globals.items.stackSize(name) / count))
    for (const [i, before] of [...steps.entries()].reverse()) {
      if (before.recipe === step.recipe && before.times < most && step.uses.every((use, cell) => isSame(use, before.uses[cell]))) return steps.with(i, { ...before, times: before.times + 1 })
      if (this.results(before.recipe).some(result => step.uses.some(use => isSame(use, result)))) break
    }
    return [...steps, step]
  }

  private get (ingredient: Ingredient, from: Point, goals: Ingredient[], lacks: boolean): { point: Point, item?: ItemKind | undefined } | undefined {
    const there = this.take(from, ingredient, goals)
    if (there) return there
    const makers = this.makersOf(ingredient).filter(({ ingredients }) => !ingredients.some(one => this.isCircle(one, [...goals, ingredient])))
    for (const recipe of makers.filter(one => this.depthOf(one) < Infinity).sort((a, b) => this.depthOf(a) - this.depthOf(b))) {
      const got = this.enough(recipe, ingredient, from, goals)
      if (got) return got
    }
    if (!lacks) return undefined
    // the part of it that is missing, if there is another part of it, and otherwise all of it
    const begun = this.missing.has(keyOf(ingredient)) ? undefined : makers.filter(recipe => !this.goesBack(recipe, ingredient)).map(recipe => ({ recipe, share: this.share(recipe, from, [...goals, ingredient]) })).filter(({ share }) => share > 0).sort((a, b) => b.share - a.share)[0]
    if (begun) return this.enough(begun.recipe, ingredient, from, goals, true)
    this.lack(ingredient)
    return { point: from }
  }

  private enough (recipe: Recipe, ingredient: Ingredient, from: Point, goals: Ingredient[], lacks = false): { point: Point, item: ItemKind } | undefined {
    for (let point = this.make(recipe, from, [...goals, ingredient], lacks); point; point = this.make(recipe, point, [...goals, ingredient], lacks)) {
      const got = this.take(point, ingredient, goals)
      if (got) return got
    }
    return undefined
  }

  /** How much of a recipe there is, from 0 to 1. */
  share ({ ingredients }: Recipe, from: Point, goals: Ingredient[]): number {
    const cells = ingredients.filter(isFilled)
    let point = from, has = 0
    for (const cell of cells) {
      const got = this.get(cell, point, goals, false)
      if (got) { point = got.point; has++ }
    }
    return has / cells.length
  }

  private lack (ingredient: Ingredient): void {
    const key = keyOf(ingredient)
    this.missing.set(key, { ingredient, count: (this.missing.get(key)?.count ?? 0) + ingredient.count })
  }

  /** What is missing, by names. */
  named (): MissingItem[] {
    const { registry } = this.globals.items
    return [...this.missing.values()].map(({ ingredient, count }) => {
      if (ingredient.type === 'tag') return { name: shortName(ingredient.tag), count, items: Object.keys(registry.itemsByName).filter(name => hasItemTag(name, ingredient.tag, this.globals.itemTags)) }
      const name = 'name' in ingredient ? ingredient.name : ingredient.type
      return { name, count, items: [name] }
    })
  }
}
