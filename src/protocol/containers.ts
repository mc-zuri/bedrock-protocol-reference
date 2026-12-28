// Whose slots the containers and the screens have. A new name of a version is a type error here until it has its place.
import type { ContainerName, WindowType } from './packets.ts'

/** "open" are the slots of a block or an entity, "ui" those of all other screens: they are the player's. */
export type Area = 'inventory' | 'armor' | 'offhand' | 'ui' | 'open' | 'bundle'
/** What a window of the server can be. */
export type WindowArea = Exclude<Area, 'bundle'>

/** The screens whose windows have one slot at most, the payment of a beacon: the client disagrees when the server writes into another. */
export const WITHOUT_SLOTS: ReadonlySet<WindowType> = new Set(['anvil', 'beacon', 'cartography', 'enchantment', 'grindstone', 'loom', 'smithing_table', 'stonecutter'])

/** Several names can mean the same slot. */
export const AREA_OF: Readonly<Record<ContainerName, Area>> = {
  hotbar: 'inventory', inventory: 'inventory', hotbar_and_inventory: 'inventory', armor: 'armor', offhand: 'offhand', dynamic: 'bundle',

  container: 'open', barrel: 'open', shulker: 'open', horse_equip: 'open', crafter: 'open',
  furnace_ingredient: 'open', blast_furnace_ingredient: 'open', smoker_ingredient: 'open', furnace_fuel: 'open', furnace_output: 'open',
  brewing_input: 'open', brewing_result: 'open', brewing_fuel: 'open',

  cursor: 'ui', creative_output: 'ui', crafting_input: 'ui', crafting_output: 'ui', beacon_payment: 'ui',
  anvil_input: 'ui', anvil_material: 'ui', anvil_result: 'ui',
  smithing_table_input: 'ui', smithing_table_material: 'ui', smithing_table_template: 'ui', smithing_table_result: 'ui',
  enchanting_input: 'ui', enchanting_lapis: 'ui',
  trade_ingredient1: 'ui', trade_ingredient2: 'ui', trade_result: 'ui', trade2_ingredient1: 'ui', trade2_ingredient2: 'ui', trade2_result: 'ui',
  loom_input: 'ui', loom_dye: 'ui', loom_material: 'ui', loom_result: 'ui',
  grindstone_input: 'ui', grindstone_additional: 'ui', grindstone_result: 'ui',
  stonecutter_input: 'ui', stonecutter_result: 'ui',
  cartography_input: 'ui', cartography_additional: 'ui', cartography_result: 'ui',

  // in no recording: the lists of the recipe book, the education edition, and what 1.26.70 has new
  recipe_construction: 'ui', recipe_nature: 'ui', recipe_items: 'ui', recipe_search: 'ui', recipe_search_bar: 'ui', recipe_equipment: 'ui', recipe_book: 'ui',
  recipe_furnace_items: 'ui', recipe_food: 'ui', recipe_blocks: 'ui', registry: 'ui',
  compcreate_input: 'ui', compcreate_output: 'ui', elemconstruct_output: 'ui', matreduce_input: 'ui', matreduce_output: 'ui', labtable_input: 'ui',
  reserved_container_a: 'ui', reserved_container_b: 'ui', reserved_container_c: 'ui', reserved_container_d: 'ui',
  disc_press_block: 'ui', disc_press_dye: 'ui', disc_press_disc: 'ui', disc_press_result_preview: 'ui', virtual_container: 'ui'
}

/** Whose slots a screen has. The server sends the contents of an "open" one when it opens, and nothing for "ui". */
export const SCREEN_AREA: Readonly<Record<WindowType, 'ui' | 'open'>> = {
  inventory: 'ui', workbench: 'ui', anvil: 'ui', enchantment: 'ui', beacon: 'ui', loom: 'ui', grindstone: 'ui', stonecutter: 'ui', cartography: 'ui',
  smithing_table: 'ui', trading: 'ui',

  container: 'open', furnace: 'open', blast_furnace: 'open', smoker: 'open', brewing_stand: 'open', dispenser: 'open', dropper: 'open', hopper: 'open',
  minecart_chest: 'open', minecart_hopper: 'open', chest_boat: 'open', horse: 'open', crafter: 'open',

  // in no recording
  none: 'open', cauldron: 'open', structure_editor: 'open', command_block: 'open', jukebox: 'open', armor: 'open', hand: 'open', lectern: 'open', hud: 'open',
  jigsaw_editor: 'open', decorated_pot: 'open', virtual_container: 'open', reserved_container: 'open',
  disc_press: 'ui', compound_creator: 'ui', element_constructor: 'ui', material_reducer: 'ui', lab_table: 'ui'
}
