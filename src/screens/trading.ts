import { offersOf, type Offer } from '../actions/trading.ts'
import { Screen } from './screen.ts'
import type { Place } from '../state/inventory.ts'

/** A villager or a wandering trader. */
export class TradingScreen extends Screen {
  /** What it sells for what. */
  get offers (): Offer[] { return offersOf(this.client.state) }

  /** Buys: `offer` is an index of `offers`. */
  async buy ({ offer: index, times = 1 }: { offer: number, times?: number }): Promise<Place> {
    const offer = this.offers[index]
    if (!offer) throw new Error(`The villager has no offer ${index}`)
    for (const { name, place, count } of offer.buy) await this.put(name, place, count * times)
    return await this.toEmpty(to => this.act('buy', { offer: index, times, to }))
  }
}
