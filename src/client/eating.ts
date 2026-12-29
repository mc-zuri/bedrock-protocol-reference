// The player eats by itself when it gets hungry, and does nothing else meanwhile.
import type { Client } from './client.ts'
import type { Gear } from './gear.ts'
import type { Wait } from './waiter.ts'
import type { Match, Stack } from '../state/inventory.ts'
import { inHand } from '../state/using.ts'

export interface EatOptions {
  /** It eats when its food is less than this, of 20. Default: 14. */
  below?: number
  /** What it may eat. Default: all that feeds and does no harm, but no golden apples. */
  food?: Match
}

/** How much they feed. What poisons, or is worth more than that, is not here. */
const FEEDS: Readonly<Record<string, number>> = {
  apple: 4, baked_potato: 5, beef: 3, beetroot: 1, beetroot_soup: 6, bread: 5, carrot: 3, cod: 2, cooked_beef: 8, cooked_chicken: 6, cooked_cod: 5, cooked_mutton: 6, cooked_porkchop: 8,
  cooked_rabbit: 5, cooked_salmon: 6, cookie: 2, dried_kelp: 1, glow_berries: 2, golden_carrot: 6, melon_slice: 2, mushroom_stew: 6, mutton: 2, porkchop: 3, potato: 1, pumpkin_pie: 8, rabbit: 3,
  rabbit_stew: 10, salmon: 2, sweet_berries: 2, tropical_fish: 1
}
const FULL = 20
/** So many ticks it does not look again when it has nothing to eat, or could not. */
const REST = 100

/** Eats from now on: gives what ends that. */
export function eatWhenHungry (client: Client, gear: Gear, useUp: (wait: Wait) => Promise<void>, { below = 14, food }: EatOptions): () => void {
  const { state: { player, screen, inventory }, internals: { turns } } = client, may: Match = food ?? (({ name }) => name in FEEDS)
  let rest = 0
  /** What fills the most without a waste, or else wastes the least. */
  const best = (missing: number) => inventory.own(may).map(stack => ({ stack, over: (FEEDS[stack.item.name] ?? 0) - missing }))
    .toSorted((a, b) => a.over > 0 || b.over > 0 ? a.over - b.over : b.over - a.over)[0]?.stack
  const eat = async ({ place, item }: Stack, wait: Wait) => {
    const { selected } = player, held = inHand(client.state)
    await gear.wear(other => other === item, 'mainhand', wait)
    // with a full hotbar what was in the hand is now where the food was
    const swapped = held && player.selected === selected && held !== item
    try { await useUp(wait) } finally {
      if (swapped) await gear.wear(other => other === inventory.at(place), 'mainhand', wait)
      else client.internals.interaction.select(selected)
    }
  }
  return client.input.onTick(() => {
    const hunger = client.player.food ?? FULL
    if (rest > 0) rest--
    else if (client.spawned && hunger < below && !turns.isBusy && !screen.window && !player.using && !player.dead && !player.bed && player.gameMode !== 'creative') {
      const stack = best(FULL - hunger)
      if (stack) turns.take(wait => eat(stack, wait)).catch(() => { rest = REST })
      else rest = REST
    }
  })
}
