// Item tags used by recipes (crafting_data item_tag descriptors).
import { shortName } from '../protocol/items.ts'

const STONES = /^(cobblestone|blackstone|cobbled_deepslate)$/

/** The server does not send which vanilla items have a tag: these are the tags that recipes use. */
const TAGS: Readonly<Record<string, RegExp>> = {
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

export function hasItemTag (itemName: string, tag: string, customTags?: ReadonlyMap<string, ReadonlySet<string>>): boolean {
  const item = shortName(itemName), plainTag = shortName(tag)
  if (customTags?.get(item)?.has(plainTag)) return true
  return TAGS[plainTag]?.test(item) ?? false
}
