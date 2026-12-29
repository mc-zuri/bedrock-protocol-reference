// An item whose use lasts: food that is eaten, a bow that is drawn.
import { isDeepStrictEqual } from 'node:util'
import { Enchantment } from '../protocol/enums.ts'
import type { Item } from '../protocol/items.ts'
import { enchantmentIn } from '../protocol/nbt.ts'
import type { ClientState } from './state.ts'

export interface ItemUse {
  readonly item: Item
  /** The first input that has it. */
  readonly since: bigint
  /** The first input in which it is over by itself; without it, it lasts until the key goes up. */
  readonly until?: bigint
}

const TICKS: Readonly<Record<string, number>> = { dried_kelp: 16, goat_horn: 20, honey_bottle: 40, brush: 200, potion: 32, milk_bucket: 32, ominous_bottle: 32 }
const HELD: ReadonlySet<string> = new Set(['bow', 'crossbow', 'trident', 'shield', 'spyglass', 'fishing_rod'])
const FOOD = /^(apple|baked_potato|beef|beetroot|bread|carrot|chicken|chorus_fruit|cod|cooked_\w+|cookie|enchanted_golden_apple|glow_berries|golden_apple|golden_carrot|melon_slice|mutton|poisonous_potato|porkchop|potato|pufferfish|pumpkin_pie|rabbit|rotten_flesh|salmon|spider_eye|sweet_berries|tropical_fish|\w+_(soup|stew))$/

export const isFood = ({ name }: Item): boolean => name === 'dried_kelp' || FOOD.test(name)

export const isDrink = ({ name }: Item): boolean => /^(potion|milk_bucket|honey_bottle|ominous_bottle)$/.test(name)

/** The server gives a stack an id when it says it again. */
const same = (a: Item | undefined, b: Item): boolean => a?.name === b.name && a.count === b.count && isDeepStrictEqual(a.nbt, b.nbt)

export const inHand = ({ inventory, player }: ClientState): Item | undefined => inventory.at({ container: 'hotbar', slot: player.selected })

/** Starts with the next input. Nothing starts with an item that acts at once, such as a snowball. */
export function startUse (state: ClientState): void {
  const { player } = state, item = inHand(state)
  if (!item) return
  const { name } = item, since = player.tick, ticks = TICKS[name] ?? (FOOD.test(name) ? 32 : undefined)
  if (ticks !== undefined) player.using = { item, since, until: since + BigInt(ticks) }
  else if (HELD.has(name)) player.using = { item, since }
}

/** Whether the use that starts in this tick is that of a trident with Riptide out of water: then it does not. */
export function startsDry ({ player: { using, tapped, tick, inWater } }: ClientState): boolean {
  const use = using ?? tapped
  return use?.since === tick && !inWater && use.item.name === 'trident' && enchantmentIn(use.item.nbt, Enchantment.Riptide) > 0
}

/** It is over when its time is, or when the item in the hand is another one, or has changed: the server loads a crossbow. */
export function endUse (state: ClientState): void {
  const { player, player: { using } } = state, item = inHand(state)
  if (using && ((using.until !== undefined && player.tick >= using.until) || !same(item, using.item))) player.using = undefined
}
