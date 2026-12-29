import type { ContainerName, WindowType } from '../protocol/packets.ts'
import { CURSOR, type Place } from '../state/inventory.ts'

const at = (container: ContainerName, slot: number): Place => ({ container, slot })

export const ANVIL = { input: at('anvil_input', 1), material: at('anvil_material', 2) }
export const BEACON = { payment: at('beacon_payment', 27) }
export const BREWING = { ingredient: at('brewing_input', 0), bottles: [1, 2, 3].map(slot => at('brewing_result', slot)), fuel: at('brewing_fuel', 4) }
export const CARTOGRAPHY = { input: at('cartography_input', 12), additional: at('cartography_additional', 13) }
export const ENCHANTING = { input: at('enchanting_input', 14), lapis: at('enchanting_lapis', 15) }
export const furnaceInput = (window: WindowType): Place => at(window === 'blast_furnace' || window === 'smoker' ? `${window}_ingredient` : 'furnace_ingredient', 0)
export const FURNACE = { fuel: at('furnace_fuel', 1), output: at('furnace_output', 2) }
export const GRINDSTONE = { input: at('grindstone_input', 16), additional: at('grindstone_additional', 17) }
export const LOOM = { input: at('loom_input', 9), material: at('loom_material', 11), dye: at('loom_dye', 10) }
export const SMITHING = { input: at('smithing_table_input', 51), material: at('smithing_table_material', 52), template: at('smithing_table_template', 53) }
export const STONECUTTER = { input: at('stonecutter_input', 3) }
export const TRADE = { first: at('trade2_ingredient1', 4), second: at('trade2_ingredient2', 5) }

const LENT: Partial<Record<WindowType, Record<string, Place>>> = {
  anvil: ANVIL, beacon: BEACON, cartography: CARTOGRAPHY, enchantment: ENCHANTING, grindstone: { additional: GRINDSTONE.additional, input: GRINDSTONE.input }, loom: LOOM, smithing_table: SMITHING, stonecutter: STONECUTTER, trading: TRADE
}

/** The crafting grid of an open crafting table, or of the inventory. */
export const gridOf = (window: WindowType | undefined): { first: number, size: number } => window === 'workbench' ? { first: 32, size: 3 } : { first: 28, size: 2 }
export const cellAt = (slot: number): Place => at('crafting_input', slot)

/** The cells of the crafting grid of a screen, row by row: those of a crafter are slots of the block. */
export function cellsOf (window: WindowType | undefined): Place[] {
  if (window === 'crafter') return Array.from({ length: 9 }, (_, slot) => at('container', slot))
  const { first, size } = gridOf(window)
  return Array.from({ length: size * size }, (_, i) => cellAt(first + i))
}

const STORES: ReadonlySet<WindowType> = new Set<WindowType>(['container', 'hopper', 'dispenser', 'dropper', 'crafter', 'minecart_chest', 'minecart_hopper', 'chest_boat'])
const FURNACES: ReadonlySet<WindowType> = new Set<WindowType>(['furnace', 'blast_furnace', 'smoker'])
const FUEL = /^(char)?coal(_block)?$|planks$|^(lava_bucket|blaze_rod|stick|bamboo)$|^wooden_|_sapling$/
/** The first slot of a workstation is for what no other one is for. */
const FOR: Partial<Record<WindowType, Array<[Place, RegExp?]>>> = {
  anvil: [[ANVIL.input]], grindstone: [[GRINDSTONE.input]], stonecutter: [[STONECUTTER.input]],
  beacon: [[BEACON.payment, /^((iron|gold|netherite)_ingot|emerald|diamond)$/]],
  brewing_stand: [[BREWING.fuel, /^blaze_powder$/], ...BREWING.bottles.map((at): [Place, RegExp] => [at, /potion$|^glass_bottle$/]), [BREWING.ingredient]],
  cartography: [[CARTOGRAPHY.additional, /^(compass|glass_pane)$/], [CARTOGRAPHY.input]],
  enchantment: [[ENCHANTING.lapis, /^lapis_lazuli$/], [ENCHANTING.input]],
  loom: [[LOOM.dye, /_dye$/], [LOOM.material, /banner_pattern$/], [LOOM.input, /banner$/]],
  smithing_table: [[SMITHING.template, /_smithing_template$/], [SMITHING.material, /_ingot$/], [SMITHING.input]]
}

export const isFurnace = (window: WindowType | undefined): boolean => window !== undefined && FURNACES.has(window)
export const isStore = (window: WindowType | undefined): boolean => window !== undefined && STORES.has(window)

/** Where a workstation takes an item with the shift key. */
export function stationSlots (window: WindowType | undefined, item: string): Place[] {
  if (window && isFurnace(window)) return [FUEL.test(item) ? FURNACE.fuel : furnaceInput(window)]
  const slots = (window && FOR[window]) ?? [], named = slots.filter(([, takes]) => takes?.test(item))
  return (named.length ? named : slots.filter(([, takes]) => !takes)).map(([at]) => at)
}

/** The cursor, and the slots of a screen that do not keep what is in them, as they are given back: only the player's own screen starts with its grid. */
export const lentTo = (window: WindowType | undefined): Place[] =>
  window === undefined || window === 'inventory' ? [...cellsOf(window), CURSOR] : [CURSOR, ...window === 'workbench' ? cellsOf(window) : Object.values(LENT[window] ?? {})]
