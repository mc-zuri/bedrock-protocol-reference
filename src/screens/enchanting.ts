import { ENCHANTING } from '../actions/slots.ts'
import { EnchantOffer } from '../protocol/enums.ts'
import type { Item } from '../protocol/items.ts'
import type { Wait } from '../client/waiter.ts'
import { Screen } from './screen.ts'
import type { Match, Stack } from '../state/inventory.ts'

const lapis = (item: Item) => item.name === 'lapis_lazuli' || (item.name === 'dye' && item.metadata === 4)

export class EnchantingScreen extends Screen {
  readonly slots = ENCHANTING

  /** Enchants an item with the offer 0, 1 or 2, which costs one to three lapis lazuli and as many levels. */
  enchant ({ item, offer = EnchantOffer.Top, ...limit }: Wait & { item: Match, offer?: EnchantOffer }): Promise<Stack> {
    return this.inTurn(limit, async wait => {
      const { screen } = this.client.state
      screen.enchantOptions = []
      await this.put(item, ENCHANTING.input, 1, wait)
      await this.put(lapis, ENCHANTING.lapis, offer + 1, wait)
      await this.client.until(() => screen.enchantOptions[offer], 'the offers of the enchanting table', wait)
      await this.act('enchantItem', { offer }, wait)
      return await this.take(ENCHANTING.input, wait)
    })
  }
}
