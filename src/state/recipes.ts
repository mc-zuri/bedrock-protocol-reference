// The recipes the server knows (crafting_data).
import { ActionError } from '../errors.ts'
import { shortName, type Ingredient, type Item, type ItemCodec } from '../protocol/items.ts'
import type { Element, Merged, PacketsIn } from '../protocol/packets.ts'
import { hasItemTag } from './item-tags.ts'
import type { ClientState } from './state.ts'

export interface Recipe {
  /** What a request calls the recipe. */
  id: number
  /** What the server calls it in every session. */
  uuid?: string
  name: string
  /** With its namespace, where it has one. */
  fullName?: string
  /** shaped, shapeless, multi, smithing_transform, smithing_trim... */
  kind: string
  /** The block it is for: crafting_table, stonecutter, smithing_table, cartography_table... */
  station: string
  /** Row by row for a shaped recipe; template, base and addition for a smithing one that has a template. */
  ingredients: Ingredient[]
  width?: number
  height?: number
  /** A crafted item and what stays behind, such as the buckets of a cake. */
  results: Item[]
  priority: number
}

type CraftingData = PacketsIn['crafting_data']
type RawRecipe = Merged<
  | NonNullable<Element<NonNullable<CraftingData['recipes']>>['recipe']>
  | Element<NonNullable<CraftingData['shaped_recipes'] | CraftingData['shapeless_recipes'] | CraftingData['multi_recipes'] | CraftingData['smithing_transform_recipes'] | CraftingData['smithing_trim_recipes']>>>

const list = <T>(value: T | T[] | undefined): T[] => value === undefined ? [] : Array.isArray(value) ? value : [value]

export function readRecipes (packet: CraftingData, items: ItemCodec): Recipe[] {
  const read = (kind: string, raw: RawRecipe | undefined): Recipe[] => {
    if (raw?.network_id === undefined) return [] // a furnace's
    const smithing = kind.startsWith('smithing')
    // up to 1.19.70 a smithing recipe has no template, and in 1.19.80 an empty one
    const ingredients = (smithing ? [raw.template, raw.base ?? raw.input, raw.addition] : [raw.input]).flat(2).filter(i => i !== undefined)
    return [{
      id: raw.network_id,
      name: shortName(raw.recipe_id ?? raw.uuid ?? kind),
      ...(raw.recipe_id?.includes(':') && { fullName: raw.recipe_id }),
      ...(raw.uuid !== undefined && { uuid: raw.uuid }),
      kind,
      station: smithing ? 'smithing_table' : raw.block ?? '',
      ingredients: ingredients.map(i => items.readIngredient(i)).filter(i => !smithing || i.type !== 'empty'),
      ...(raw.width !== undefined && raw.height !== undefined && { width: raw.width, height: raw.height }),
      results: [...list(raw.output), ...list(raw.result)].map(i => items.read(i)).filter((i): i is Item => i !== undefined),
      priority: raw.priority ?? 0
    }]
  }
  if (packet.recipes) return packet.recipes.flatMap(({ type, recipe }) => read(String(type), recipe))
  // from 1.26.40 there is a list for each kind, which the client reads in this order
  const kinds = {
    shapeless: packet.shapeless_recipes, shaped: packet.shaped_recipes, multi: packet.multi_recipes, shulker_box: packet.shulker_box_recipes,
    shapeless_chemistry: packet.shapeless_chemistry_recipes, shaped_chemistry: packet.shaped_chemistry_recipes,
    smithing_transform: packet.smithing_transform_recipes, smithing_trim: packet.smithing_trim_recipes
  }
  return Object.entries(kinds).flatMap(([kind, recipes]) => (recipes ?? []).flatMap((recipe: RawRecipe) => read(kind, recipe)))
}

export function recipeOf (state: ClientState, id: number): Recipe {
  const recipe = state.globals.recipes.find(r => r.id === id)
  if (!recipe) throw new ActionError('not_possible', `The server has no recipe ${id}`)
  return recipe
}

/** The recipe of a workstation that takes these items, in this order. */
export function findRecipe (state: ClientState, station: string, used: Item[], result: (item: Item) => boolean = () => true): Recipe | undefined {
  return state.globals.recipes.find(({ station: s, ingredients, results: [first] }) => s === station && ingredients.length === used.length &&
    used.every((item, i) => matches(item, ingredients[i], state.globals.itemTags)) && (!first || result(first)))
}

/** The same; an error when there is none. */
export function recipeFor (state: ClientState, station: string, used: Item[], result?: (item: Item) => boolean): Recipe {
  const recipe = findRecipe(state, station, used, result)
  if (!recipe) throw new ActionError('not_possible', `The server has no recipe of the ${station} for ${used.map(i => i.name).join(', ')}`)
  return recipe
}

export function matches ({ name, metadata, variant = metadata }: Pick<Item, 'name' | 'metadata' | 'variant'>, ingredient: Ingredient | undefined, customTags?: ReadonlyMap<string, ReadonlySet<string>>): boolean {
  switch (ingredient?.type) {
    case 'item': return name === ingredient.name && (ingredient.metadata === undefined || variant === ingredient.metadata)
    case 'alias': return name === ingredient.name
    case 'tag': return hasItemTag(name, ingredient.tag, customTags)
    default: return false
  }
}

/** The grid of the inventory, 2 by 2, is too small for it. */
export const needsTable = ({ ingredients, width = 0, height = 0 }: Recipe): boolean => width ? width > 2 || height > 2 : ingredients.length > 4

/** What the stonecutter shows for an item: the recipes in the order in which the server lists them. */
export const stoneRecipes = ({ globals: { recipes, itemTags } }: ClientState, item: Item | undefined): Recipe[] =>
  item ? recipes.filter(({ station, ingredients: [first] }) => station === 'stonecutter' && matches(item, first, itemTags)) : []
