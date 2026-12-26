// The workstations. Each function works on the open screen of its block: client.openBlock(position) first.
// An item is named by its name or by a function; the result goes into an empty slot of the player, which is returned.
import type { InventoryClient } from './client.ts'
import { matches, type Recipe } from './recipes.ts'
import type { Draft, Match, Place } from './inventory.ts'
import type { Item, ItemLike } from './items.ts'
import type { Action } from './requests.ts'

const at = (container: string, slot: number): Place => ({ container, slot })

export const ANVIL = { input: at('anvil_input', 1), material: at('anvil_material', 2) }
export const BEACON = { payment: at('beacon_payment', 27) }
export const CARTOGRAPHY = { input: at('cartography_input', 12), additional: at('cartography_additional', 13) }
export const ENCHANTING = { input: at('enchanting_input', 14), lapis: at('enchanting_lapis', 15) }
export const GRINDSTONE = { input: at('grindstone_input', 16), additional: at('grindstone_additional', 17) }
export const LOOM = { input: at('loom_input', 9), dye: at('loom_dye', 10), material: at('loom_material', 11) }
export const SMITHING = { input: at('smithing_table_input', 51), material: at('smithing_table_material', 52), template: at('smithing_table_template', 53) }
export const STONECUTTER = { input: at('stonecutter_input', 3) }
export const TRADE = { first: at('trade2_ingredient1', 4), second: at('trade2_ingredient2', 5) }
export const BREWING = { ingredient: at('brewing_input', 0), bottles: [1, 2, 3].map(slot => at('brewing_result', slot)), fuel: at('brewing_fuel', 4) }
export const FURNACE = {
  ingredient: { furnace: at('furnace_ingredient', 0), blast_furnace: at('blast_furnace_ingredient', 0), smoker: at('smoker_ingredient', 0) } as Record<string, Place>,
  fuel: at('furnace_fuel', 1),
  output: at('furnace_output', 2)
}

/** Before a version has an action for a craft, the client sends non_implemented and the result it expects. */
const actionFrom = (client: InventoryClient, protocol: number, action: Action): Action =>
  client.version.protocol >= protocol && client.version.actions.has(action.type) ? action : { type: 'non_implemented' }

function expectScreen (client: InventoryClient, ...types: string[]): void {
  if (!types.includes(client.window?.type ?? '')) throw new Error(`Open a ${types[0]} first: ${client.window ? `a ${client.window.type}` : 'nothing'} is open`)
}

/** Sends a craft and gives the slot of its first result. */
async function finish (client: InventoryClient, build: (draft: Draft) => void): Promise<Place> {
  const [to] = client.inventory.empty()
  if (!to) throw new Error('The inventory is full')
  await client.request(draft => { build(draft); draft.output(to) })
  return to
}

function recipeFor (client: InventoryClient, station: string, items: Item[], result: (item: Item) => boolean = () => true): Recipe {
  const recipe = client.recipes.find(r => r.station === station && r.ingredients.length === items.length && r.ingredients.every((ingredient, i) => matches(items[i], ingredient)) && (!r.results[0] || result(r.results[0])))
  if (!recipe) throw new Error(`The server has no recipe of the ${station} for ${items.map(i => i.name).join(', ')}`)
  return recipe
}

const compound = (value: any) => ({ type: 'compound', name: '', value })
const int = (value: number) => ({ type: 'int', value })
const tags = (item: ItemLike) => item.nbt?.value ?? {}
const damageOf = (item: ItemLike): number => tags(item).Damage?.value ?? 0

/** Repairs an item with a material or another item, or combines it with an enchanted book; `name` renames it. */
export async function anvil (client: InventoryClient, { item, material, count = 1, name }: { item: Match, material?: Match, count?: number, name?: string }): Promise<Place> {
  expectScreen(client, 'anvil')
  await client.put(item, ANVIL.input)
  if (material) await client.put(material, ANVIL.material, count)
  return await finish(client, draft => {
    const input = draft.at(ANVIL.input)!
    if (name !== undefined) { draft.names.push(name); draft.cause = 'anvil_text' }
    draft.craft({ type: 'optional', recipe: 0, name: 0 }, [input], 1, false)
    if (material) draft.consume(ANVIL.material, count)
    draft.consume(ANVIL.input, input.count)
  })
}

/** Works on a map, or makes an empty one of paper; with a compass it shows where the player is. */
export async function cartography (client: InventoryClient, { item, additional, name = '' }: { item: Match, additional?: Match, name?: string }): Promise<Place> {
  expectScreen(client, 'cartography')
  await client.put(item, CARTOGRAPHY.input, 1)
  if (additional) await client.put(additional, CARTOGRAPHY.additional, 1)
  return await finish(client, draft => {
    const used = [CARTOGRAPHY.input, CARTOGRAPHY.additional].slice(0, additional ? 2 : 1)
    const recipe = recipeFor(client, 'cartography_table', used.map(place => draft.at(place)!))
    draft.names.push(name)
    draft.cause = 'cartography_text'
    draft.craft({ type: 'optional', recipe: recipe.id, name: 0 }, recipe.results, 1, false)
    for (const place of used) draft.consume(place)
  })
}

/** Enchants an item with the offer 0, 1 or 2, which costs one to three lapis lazuli and as many levels. */
export async function enchant (client: InventoryClient, { item, offer = 0 }: { item: Match, offer?: number }): Promise<Place> {
  expectScreen(client, 'enchantment')
  client.enchantOptions = []
  await client.put(item, ENCHANTING.input, 1)
  await client.put(lapis, ENCHANTING.lapis, offer + 1)
  const option = await client.until(() => client.enchantOptions[offer], 'the offers of the enchanting table')
  await client.request(draft => {
    const { name, metadata, nbt } = draft.at(ENCHANTING.input)!
    const enchants = [option.equip_enchants, option.held_enchants, option.self_enchants].flat()
    const ench = enchants.map((e: any) => ({ id: { type: 'short', value: e.id }, lvl: { type: 'short', value: e.level } }))
    const enchanted = compound({ ...tags({ name, count: 1, nbt }), ench: { type: 'list', value: { type: 'compound', value: ench } } })
    // the offer's id is unsigned on the wire of both packets
    draft.craft({ type: 'craft_recipe', recipe: zigzag(option.option_id), times: 1 }, [{ name: name === 'book' ? 'enchanted_book' : name, metadata, count: 1, nbt: enchanted }])
      .consume(ENCHANTING.input).output(ENCHANTING.input).consume(ENCHANTING.lapis, offer + 1)
  })
  return await client.take(ENCHANTING.input)
}

const lapis = (item: Item) => item.name === 'lapis_lazuli' || (item.name === 'dye' && item.metadata === 4)
const zigzag = (n: number) => (n << 1 ^ n >> 31) >>> 0

/** Takes the enchantments off an item, or repairs it with another one. */
export async function grindstone (client: InventoryClient, { item, additional }: { item: Match, additional?: Match }): Promise<Place> {
  expectScreen(client, 'grindstone')
  let placed = await client.put(item, GRINDSTONE.input, 1)
  if (additional) placed = await client.put(additional, GRINDSTONE.additional, 1)
  return await finish(client, draft => {
    const input = draft.at(GRINDSTONE.input)!, second = additional && draft.at(GRINDSTONE.additional)
    const named = client.version.actions.has('craft_grindstone_request')
    let damage = damageOf(input)
    if (second) { // what is left of both, and 5% more
      const max = client.items.durability(input.name) ?? 0
      damage = Math.max(0, damage + damageOf(second) - max - Math.floor(max * 5 / 100))
    }
    // the request that put the last item in; for two items it is the first one's stack id from 1.20.0
    const recipe = second && client.version.protocol >= 589 ? input.stackId : placed.id
    const { ench: _, ...rest } = tags(input)
    const result: ItemLike = {
      name: input.name === 'enchanted_book' ? 'book' : input.name,
      metadata: input.metadata,
      count: 1,
      nbt: compound({ ...rest, Damage: int(damage), ...(named && { RepairCost: int(0) }) })
    }
    draft.craft(named ? { type: 'craft_grindstone_request', recipe, times: 1, cost: 0 } : { type: 'non_implemented' }, [result]).consume(GRINDSTONE.input)
    if (second) draft.consume(GRINDSTONE.additional)
  })
}

const DYES = ['black', 'red', 'green', 'brown', 'blue', 'purple', 'cyan', 'light_gray', 'gray', 'pink', 'lime', 'yellow', 'light_blue', 'magenta', 'orange', 'white']

/** Adds a pattern to a banner. `pattern` is its code, such as "bo" for a border; some need a banner pattern item. */
export async function loom (client: InventoryClient, { banner, dye, pattern, material }: { banner: Match, dye: Match, pattern: string, material?: Match }): Promise<Place> {
  expectScreen(client, 'loom')
  await client.put(banner, LOOM.input, 1)
  await client.put(dye, LOOM.dye, 1)
  if (material) await client.put(material, LOOM.material, 1)
  return await finish(client, draft => {
    const { name, metadata, nbt } = draft.at(LOOM.input)!
    const color = colorOf(draft.at(LOOM.dye)!)
    const before = tags({ name, count: 1, nbt })
    const patterns = [...(before.Patterns?.value.value ?? []), { Color: int(color), Pattern: { type: 'string', value: pattern } }]
    const result = { name, metadata, count: 1, nbt: compound({ ...before, Patterns: { type: 'list', value: { type: 'compound', value: patterns } } }) }
    draft.craft(client.version.actions.has('craft_loom_request') ? { type: 'craft_loom_request', pattern, times: 1 } : { type: 'non_implemented' }, [result])
      .consume(LOOM.input).consume(LOOM.dye)
  })
}

/** The number of a dye's color: black is 0, white 15. Old versions keep it in the metadata, and have ink for black. */
function colorOf ({ name, metadata }: Item): number {
  if (name === 'dye') return metadata > 15 ? { 16: 0, 17: 3, 18: 4, 19: 15 }[metadata] ?? 0 : metadata
  const color = DYES.indexOf(name.replace(/_dye$/, ''))
  return color >= 0 ? color : { ink_sac: 0, cocoa_beans: 3, lapis_lazuli: 4, bone_meal: 15 }[name] ?? 0
}

/** Upgrades an item, or trims armor. The template is needed from 1.20. */
export async function smith (client: InventoryClient, { item, material, template }: { item: Match, material: Match, template?: Match }): Promise<Place> {
  expectScreen(client, 'smithing_table')
  if (template) await client.put(template, SMITHING.template, 1)
  await client.put(item, SMITHING.input, 1)
  await client.put(material, SMITHING.material, 1)
  return await finish(client, draft => {
    const used = [SMITHING.template, SMITHING.input, SMITHING.material].slice(template ? 0 : 1)
    const stacks = used.map(place => draft.at(place)!)
    const input = draft.at(SMITHING.input)!
    const after = (result: ItemLike): ItemLike[] => [{ ...result, count: 1, nbt: compound({ Damage: int(0), ...tags(input) }) }]
    if (client.version.protocol < 486) { // the server may not even list these recipes: the client knows them
      draft.craft({ type: 'non_implemented' }, after({ name: input.name.replace('diamond_', 'netherite_'), metadata: 0, count: 1 }))
    } else {
      const recipe = recipeFor(client, 'smithing_table', stacks)
      const [result = input] = recipe.results
      draft.craft({ type: 'craft_recipe', recipe: recipe.id, times: 1 }, after(result))
    }
    for (const place of template || client.version.protocol >= 582 ? used : used.reverse()) draft.consume(place)
  })
}

/** Cuts stone into `result`, a name or an item: old slabs and stairs differ in the metadata only. */
export async function stonecut (client: InventoryClient, { item, result, times = 1 }: { item: Match, result: Match, times?: number }): Promise<Place> {
  expectScreen(client, 'stonecutter')
  await client.put(item, STONECUTTER.input, times)
  const each = client.version.repeats.has('craft_recipe') ? times : 1
  const [to] = client.inventory.empty()
  if (!to) throw new Error('The inventory is full')
  const cut = (draft: Draft) => {
    const input = draft.at(STONECUTTER.input)!
    const wanted = typeof result === 'string' ? (i: Item) => i.name === result.replace(/^minecraft:/, '') : result
    const recipe = recipeFor(client, 'stonecutter', [input], wanted)
    const action = actionFrom(client, 475, { type: 'craft_recipe', recipe: recipe.id, times: each })
    // from 1.18.30 the client leaves the result to the server
    draft.craft(action, recipe.results, each, client.version.protocol < 503).consume(STONECUTTER.input, each).output(to)
  }
  for (let done = 0; done < times; done += each) await client.request(cut)
  return to
}

/** Pays the beacon for its effects: 1 speed, 3 haste, 5 strength, 8 jump boost, 10 regeneration, 11 resistance. */
export async function beacon (client: InventoryClient, { payment, primary, secondary = 0 }: { payment: Match, primary: number, secondary?: number }): Promise<void> {
  expectScreen(client, 'beacon')
  await client.put(payment, BEACON.payment, 1)
  await client.request(draft => {
    draft.actions.push({ type: 'beacon_payment', primary, secondary })
    draft.destroy(BEACON.payment, 1)
  })
}

/** Buys from the open villager: `offer` is an index of client.offers. */
export async function trade (client: InventoryClient, { offer, times = 1 }: { offer: number, times?: number }): Promise<Place> {
  expectScreen(client, 'trading')
  const raw = client.offers[offer]
  if (!raw) throw new Error(`The villager has ${client.offers.length} offers, not ${offer + 1}`)
  const item = (tag: any): ItemLike | undefined => tag?.value.Name?.value && ({
    name: tag.value.Name.value.replace(/^minecraft:/, ''), count: tag.value.Count.value, metadata: tag.value.Damage?.value ?? 0, ...(tag.value.tag && { nbt: compound(tag.value.tag.value) })
  })
  const buy = [[item(raw.buyA), raw.buyCountA?.value, TRADE.first], [item(raw.buyB), raw.buyCountB?.value, TRADE.second]]
    .filter((b): b is [ItemLike, number | undefined, Place] => !!b[0]).map(([{ name, count }, price, place]) => ({ name, place, count: (price || count) * times }))
  for (const { name, place, count } of buy) await client.put(name, place, count)
  return await finish(client, draft => {
    draft.craft({ type: 'craft_recipe', recipe: raw.netId.value, times }, [item(raw.sell)!], times)
    for (const { place, count } of buy) draft.consume(place, count)
  })
}

/** Puts an item and its fuel into a furnace, blast furnace or smoker, and takes the result when all of it is done. */
export async function smelt (client: InventoryClient, { item, fuel, count = 1, timeout = 10_000 * count + 5000 }: { item: Match, fuel?: Match, count?: number, timeout?: number }): Promise<Place> {
  expectScreen(client, 'furnace', 'blast_furnace', 'smoker')
  if (fuel) await client.put(fuel, FURNACE.fuel, 1)
  await client.put(item, FURNACE.ingredient[client.window!.type], count)
  await client.until(() => client.inventory.at(FURNACE.output)?.count === count, 'the furnace', timeout)
  return await client.take(FURNACE.output)
}

/** Fills a brewing stand, waits until the potions have changed and takes them. */
export async function brew (client: InventoryClient, { ingredient, bottle, bottles = 1, fuel = 'blaze_powder', timeout = 30_000 }: { ingredient: Match, bottle: Match, bottles?: number, fuel?: Match, timeout?: number }): Promise<Place[]> {
  expectScreen(client, 'brewing_stand')
  const used = BREWING.bottles.slice(0, bottles)
  for (const place of used) await client.put(bottle, place, 1)
  const before = used.map(place => client.inventory.at(place)!)
  await client.put(fuel, BREWING.fuel, 1)
  await client.put(ingredient, BREWING.ingredient, 1)
  await client.until(() => used.every((place, i) => {
    const now = client.inventory.at(place)
    return now && (now.name !== before[i].name || now.metadata !== before[i].metadata)
  }), 'the brewing stand', timeout)
  const taken: Place[] = []
  for (const place of used) taken.push(await client.take(place))
  return taken
}
