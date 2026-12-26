// The recipes the server knows (crafting_data).
import { shortName, type Ingredient, type Item, type ItemCodec } from './items.ts'

export interface Recipe {
  /** What a request calls the recipe. */
  id: number
  name: string
  kind: 'shaped' | 'shapeless' | 'multi' | 'smithing_transform' | 'smithing_trim' | string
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

export function readRecipes (params: any, items: ItemCodec): Recipe[] {
  const read = (kind: string, raw: any): Recipe => {
    const smithing = kind.startsWith('smithing')
    const ingredients = smithing ? [raw.template, raw.base ?? raw.input, raw.addition] : (raw.input ?? []).flat()
    return {
      id: raw.network_id,
      name: shortName(raw.recipe_id ?? kind),
      kind,
      station: smithing ? 'smithing_table' : raw.block ?? '',
      ingredients: ingredients.map((i: any) => items.readIngredient(i)),
      ...(raw.width && { width: raw.width, height: raw.height }),
      results: (raw.output ?? (raw.result ? [raw.result] : [])).map((i: any) => items.read(i)).filter((i: Item | undefined) => i),
      priority: raw.priority ?? 0
    }
  }
  if (params.recipes) return params.recipes.filter((r: any) => r.recipe.network_id !== undefined).map((r: any) => read(r.type, r.recipe))
  // from 1.26.40 there is a list for each kind: shaped_recipes, multi_recipes...
  return Object.entries<any>(params).filter(([key]) => key.endsWith('_recipes') && !key.startsWith('potion_') && key !== 'clear_recipes')
    .flatMap(([key, list]) => list.map((raw: any) => read(key.replace('_recipes', ''), raw)))
}

export function matches (item: Pick<Item, 'name' | 'metadata'>, ingredient: Ingredient): boolean {
  switch (ingredient.type) {
    case 'item': return item.name === ingredient.name && (ingredient.metadata === undefined || item.metadata === ingredient.metadata)
    case 'alias': return item.name === ingredient.name
    case 'tag': return TAGS[shortName(ingredient.tag)]?.test(item.name) ?? false
    default: return false
  }
}

const STONES = /^(cobblestone|blackstone|cobbled_deepslate)$/

/** The server does not send which items have a tag: these are the tags that recipes use. */
const TAGS: Record<string, RegExp> = {
  planks: /^planks$|_planks$/,
  wooden_slabs: /^wooden_slab$|^(oak|spruce|birch|jungle|acacia|dark_oak|mangrove|cherry|pale_oak|bamboo|crimson|warped)_slab$/,
  logs: /^(log2?|wood)$|_(log|wood|stem|hyphae)$/,
  logs_that_burn: /^(log2?|wood)$|^(?!crimson|warped|stripped_crimson|stripped_warped).*_(log|wood)$/,
  coals: /^(coal|charcoal)$/,
  wool: /^wool$|_wool$/,
  egg: /^(blue_|brown_)?egg$/,
  mushrooms_for_stew: /^(red|brown)_mushroom$/,
  stone_tool_materials: STONES,
  stone_crafting_materials: STONES,
  soul_fire_base_blocks: /^soul_(sand|soil)$/,
  metal_nuggets: /^(iron|gold|copper)_nugget$/,
  is_pickaxe: /_pickaxe$/,
  decorated_pot_sherds: /^brick$|_pottery_sherd$/,
  trim_templates: /_armor_trim_smithing_template$/,
  trimmable_armors: /_(helmet|chestplate|leggings|boots)$/,
  trim_materials: /^(amethyst_shard|copper_ingot|diamond|emerald|gold_ingot|iron_ingot|lapis_lazuli|netherite_ingot|quartz|redstone|resin_brick)$/
}
