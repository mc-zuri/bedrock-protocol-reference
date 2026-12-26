// The workstations. Each function works on the open screen of its block: client.openBlock(position) first.
// An item is named by its name or by a function; the result goes into an empty slot of the player, which is returned.
import { ANVIL, BEACON, BREWING, CARTOGRAPHY, ENCHANTING, FURNACE, FURNACES, GRINDSTONE, LOOM, SMITHING, STONECUTTER, offersOf } from './actions/index.ts'
import type { InventoryClient } from './client.ts'
import type { Match, Place } from './inventory.ts'
import { shortName, type Item } from './items.ts'
import type { WindowType } from '@bedrock-reference/core'
import { recipeFor } from './recipes.ts'

function expectScreen ({ window }: InventoryClient, ...types: WindowType[]): void {
  if (!window || !types.includes(window.type)) throw new Error(`Open a ${types[0]} first: ${window ? `a ${window.type}` : 'nothing'} is open`)
}

/** Repairs an item with a material or another item, or combines it with an enchanted book; `name` renames it. */
export async function anvil (client: InventoryClient, { item, material, count = 1, name }: { item: Match, material?: Match | undefined, count?: number, name?: string | undefined }): Promise<Place> {
  expectScreen(client, 'anvil')
  await client.put(item, ANVIL.input)
  if (material) await client.put(material, ANVIL.material, count)
  return await client.toEmpty(to => client.act('combineInAnvil', { count: material ? count : 0, name, to }))
}

/** Works on a map, or makes an empty one of paper; with a compass it shows where the player is. */
export async function cartography (client: InventoryClient, { item, additional, name = '' }: { item: Match, additional?: Match | undefined, name?: string }): Promise<Place> {
  expectScreen(client, 'cartography')
  await client.put(item, CARTOGRAPHY.input, 1)
  if (additional) await client.put(additional, CARTOGRAPHY.additional, 1)
  return await client.toEmpty(to => client.act('drawMap', { name, to }))
}

/** Enchants an item with the offer 0, 1 or 2, which costs one to three lapis lazuli and as many levels. */
export async function enchant (client: InventoryClient, { item, offer = 0 }: { item: Match, offer?: number }): Promise<Place> {
  expectScreen(client, 'enchantment')
  client.state.enchantOptions = []
  await client.put(item, ENCHANTING.input, 1)
  await client.put(lapis, ENCHANTING.lapis, offer + 1)
  await client.until(() => client.state.enchantOptions[offer], 'the offers of the enchanting table')
  await client.act('enchantItem', { offer })
  return await client.take(ENCHANTING.input)
}

const lapis = (item: Item) => item.name === 'lapis_lazuli' || (item.name === 'dye' && item.metadata === 4)

/** Takes the enchantments off an item, or repairs it with another one. */
export async function grindstone (client: InventoryClient, { item, additional }: { item: Match, additional?: Match | undefined }): Promise<Place> {
  expectScreen(client, 'grindstone')
  await client.put(item, GRINDSTONE.input, 1)
  if (additional) await client.put(additional, GRINDSTONE.additional, 1)
  return await client.toEmpty(to => client.act('grind', { to }))
}

/** Adds a pattern to a banner. `pattern` is its code, such as "bo" for a border; some need a banner pattern item. */
export async function loom (client: InventoryClient, { banner, dye, pattern, material }: { banner: Match, dye: Match, pattern: string, material?: Match | undefined }): Promise<Place> {
  expectScreen(client, 'loom')
  await client.put(banner, LOOM.input, 1)
  await client.put(dye, LOOM.dye, 1)
  if (material) await client.put(material, LOOM.material, 1)
  return await client.toEmpty(to => client.act('applyPattern', { pattern, to }))
}

/** Upgrades an item, or trims armor. The template is needed from 1.20. */
export async function smith (client: InventoryClient, { item, material, template }: { item: Match, material: Match, template?: Match | undefined }): Promise<Place> {
  expectScreen(client, 'smithing_table')
  if (template) await client.put(template, SMITHING.template, 1)
  await client.put(item, SMITHING.input, 1)
  await client.put(material, SMITHING.material, 1)
  return await client.toEmpty(to => client.act('smithItem', { to }))
}

/** Cuts stone into `result`, a name or an item: old slabs and stairs differ in the metadata only. */
export async function stonecut (client: InventoryClient, { item, result, times = 1 }: { item: Match, result: Match, times?: number }): Promise<Place> {
  expectScreen(client, 'stonecutter')
  await client.put(item, STONECUTTER.input, times)
  const input = client.inventory.at(STONECUTTER.input)
  if (!input) throw new Error('The stonecutter is empty')
  const { id } = recipeFor(client.state, 'stonecutter', [input], typeof result === 'string' ? i => i.name === shortName(result) : result)
  const each = client.context.version.repeats.has('craft_recipe') ? times : 1
  return await client.toEmpty(async to => {
    for (let done = 0; done < times; done += each) await client.act('cutStone', { recipe: id, times: each, to })
  })
}

/** Pays the beacon for its effects: 1 speed, 3 haste, 5 strength, 8 jump boost, 10 regeneration, 11 resistance. */
export async function beacon (client: InventoryClient, { payment, primary, secondary = 0 }: { payment: Match, primary: number, secondary?: number }): Promise<void> {
  expectScreen(client, 'beacon')
  await client.put(payment, BEACON.payment, 1)
  await client.act('payBeacon', { primary, secondary })
}

/** Buys from the open villager: `offer` is an index of `offersOf`. */
export async function trade (client: InventoryClient, { offer: index, times = 1 }: { offer: number, times?: number }): Promise<Place> {
  expectScreen(client, 'trading')
  const offer = offersOf(client.state)[index]
  if (!offer) throw new Error(`The villager has no offer ${index}`)
  for (const { name, place, count } of offer.buy) await client.put(name, place, count * times)
  return await client.toEmpty(to => client.act('buy', { offer: index, times, to }))
}

/** How long a furnace needs for an item, and a brewing stand for its potions, with time to spare: in ticks. */
const SMELTING = 200, BREWING_TIME = 400, SPARE = 100

/** Puts an item and its fuel into a furnace, blast furnace or smoker, and takes the result when all of it is done. */
export async function smelt (client: InventoryClient, { item, fuel, count = 1, limit = SMELTING * count + SPARE }: { item: Match, fuel?: Match | undefined, count?: number, limit?: number }): Promise<Place> {
  const ingredient = client.window && FURNACES[client.window.type]
  if (!ingredient) throw new Error('Open a furnace, blast furnace or smoker first')
  if (fuel) await client.put(fuel, FURNACE.fuel, 1)
  await client.put(item, ingredient, count)
  await client.until(() => client.inventory.at(FURNACE.output)?.count === count, 'the furnace', limit)
  return await client.take(FURNACE.output)
}

/** Fills a brewing stand, waits until the potions have changed and takes them. */
export async function brew (client: InventoryClient, { ingredient, bottle, bottles = 1, fuel = 'blaze_powder', limit = BREWING_TIME + SPARE }: { ingredient: Match, bottle: Match, bottles?: number, fuel?: Match, limit?: number }): Promise<Place[]> {
  expectScreen(client, 'brewing_stand')
  const used = BREWING.bottles.slice(0, bottles)
  for (const place of used) await client.put(bottle, place, 1)
  await client.put(fuel, BREWING.fuel, 1)
  const kind = (place: Place) => { const item = client.inventory.at(place); return item && `${item.name} ${item.metadata}` }
  const before = used.map(kind)
  await client.put(ingredient, BREWING.ingredient, 1)
  await client.until(() => used.every((place, i) => { const now = kind(place); return now && now !== before[i] }), 'the brewing stand', limit)
  const taken: Place[] = []
  for (const place of used) taken.push(await client.take(place))
  return taken
}
