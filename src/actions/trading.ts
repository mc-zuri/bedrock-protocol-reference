import { ActionError } from '../errors.ts'
import type { Build, To } from './action.ts'
import { TRADE } from './slots.ts'
import { shortName, type ItemLike } from '../protocol/items.ts'
import { compoundIn, numberIn, root, stringIn, type Tagged } from '../protocol/nbt.ts'
import type { Place } from '../state/inventory.ts'
import type { ClientState } from '../state/state.ts'

export interface Offer { /** What a request calls it. */ recipe: number, sell: ItemLike, buy: Array<{ name: string, count: number, place: Place }>, /** How often it can still be bought, until the villager works again. */ left: number }

function itemIn (tags: Tagged | undefined): ItemLike | undefined {
  const name = stringIn(tags?.['Name'])
  if (!tags || !name) return undefined
  const nbt = compoundIn(tags['tag'])
  return { name: shortName(name), count: numberIn(tags['Count']) ?? 1, metadata: numberIn(tags['Damage']) ?? 0, ...(nbt && { nbt: root(nbt) }) }
}

/** What the open villager sells for what. */
export const offersOf = (state: ClientState): Offer[] => state.screen.offers.flatMap(raw => {
  const sell = itemIn(compoundIn(raw['sell'])), recipe = numberIn(raw['netId'])
  if (!sell || recipe === undefined) return []
  const price = (tag: string, place: Place) => {
    const item = itemIn(compoundIn(raw[tag]))
    return item ? [{ name: item.name, place, count: numberIn(raw[tag.replace('buy', 'buyCount')]) || item.count }] : []
  }
  return [{ recipe, sell, left: (numberIn(raw['maxUses']) ?? Infinity) - (numberIn(raw['uses']) ?? 0), buy: [...price('buyA', TRADE.first), ...price('buyB', TRADE.second)] }]
})

/** Whether the slots have the price of an offer. */
export const paid = ({ inventory }: ClientState, { buy }: Offer): boolean =>
  buy.every(({ name, count, place }) => { const item = inventory.at(place); return item?.name === name && item.count >= count })

/** Puts the player's first stack of what a slot of an offer takes into it; nothing when there is none. */
export const payIn: Build<{ name: string, place: Place }> = (draft, { name, place }) => {
  const [stack] = draft.own(name)
  if (stack) draft.move({ container: 'hotbar_and_inventory', slot: stack.place.slot }, place)
}

/** Buys with what is in the slots. `offer` is an index of `offersOf`. */
export const buy: Build<To & { offer: number, times?: number }> = (draft, { offer: index, times = 1, to }) => {
  const offers = offersOf(draft.state), offer = offers[index]
  if (!offer) throw new ActionError('not_possible', `The villager has ${offers.length} offers, not ${index + 1}`)
  draft.craft({ type: 'craft_recipe', recipe: offer.recipe, times }, [offer.sell], times)
  for (const { place, count } of offer.buy) draft.consume(place, count * times)
  draft.output(to)
}
