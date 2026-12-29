import { ENCHANTING } from '../actions/slots.ts'
import { EnchantOffer } from '../protocol/enums.ts'
import type { Item } from '../protocol/items.ts'
import type { Wait } from '../client/waiter.ts'
import { Screen } from './screen.ts'
import type { EnchantOption } from '../state/screen.ts'
import type { Match, Stack } from '../state/inventory.ts'

export const isLapis = (item: Item): boolean => item.name === 'lapis_lazuli' || (item.name === 'dye' && item.metadata === 4)

export class EnchantingScreen extends Screen {
  readonly slots = ENCHANTING

  /** Enchants an item with the offer 0, 1 or 2, which costs one to three lapis lazuli and as many levels. */
  enchant ({ item, offer = EnchantOffer.Top, ...limit }: Wait & { item: Match, offer?: EnchantOffer }): Promise<Stack> {
    return this.inTurn(limit, async wait => {
      await this.putInput(item, wait)
      const lacks = offer + 1 - (this.lapis?.count ?? 0)
      if (lacks > 0) await this.putLapis(lacks, wait)
      await this.choose(offer, wait)
      return await this.takeInput(wait)
    })
  }

  // By hand

  get input (): Item | undefined { return this.at(ENCHANTING.input) }
  /** The table makes its offers when the item is in it: `choose` waits for them. */
  putInput (match: Match, limit: Wait = {}): Promise<number> {
    return this.inTurn(limit, wait => {
      this.client.state.screen.enchantOptions = []
      return this.put(match, ENCHANTING.input, 1, wait)
    })
  }
  takeInput (limit?: Wait): Promise<Stack> { return this.take(ENCHANTING.input, undefined, limit) }
  get lapis (): Item | undefined { return this.at(ENCHANTING.lapis) }
  putLapis (count?: number, limit?: Wait): Promise<number> { return this.put(isLapis, ENCHANTING.lapis, count, limit) }
  takeLapis (count?: number, limit?: Wait): Promise<Stack> { return this.take(ENCHANTING.lapis, count, limit) }
  /** What the table offers for the item that is in it: `cost` is the levels that the player must have. */
  get offers (): EnchantOption[] { return this.client.state.screen.enchantOptions }
  /** Enchants the item that is in it, which stays there: 0, 1 or 2. */
  choose (offer: EnchantOffer, limit: Wait = {}): Promise<void> {
    return this.inTurn(limit, async wait => {
      await this.client.until(() => this.offers[offer], 'the offers of the enchanting table', wait)
      await this.act('enchantItem', { offer }, wait)
    })
  }
}
