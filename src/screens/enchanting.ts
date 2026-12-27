import { ENCHANTING } from '../actions/slots.ts'
import { EnchantOffer } from '../protocol/enums.ts'
import type { Item } from '../protocol/items.ts'
import { Screen } from './screen.ts'
import type { Match, Place } from '../state/inventory.ts'

const lapis = (item: Item) => item.name === 'lapis_lazuli' || (item.name === 'dye' && item.metadata === 4)

export class EnchantingScreen extends Screen {
  /** Enchants an item with the offer 0, 1 or 2, which costs one to three lapis lazuli and as many levels. */
  async enchant ({ item, offer = EnchantOffer.Top }: { item: Match, offer?: EnchantOffer }): Promise<Place> {
    const { screen } = this.client.state
    screen.enchantOptions = []
    await this.put(item, ENCHANTING.input, 1)
    await this.put(lapis, ENCHANTING.lapis, offer + 1)
    await this.client.until(() => screen.enchantOptions[offer], 'the offers of the enchanting table')
    await this.act('enchantItem', { offer })
    return await this.take(ENCHANTING.input)
  }
}
