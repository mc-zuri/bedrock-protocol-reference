import { TRADE } from '../actions/slots.ts'
import { ActionError } from '../errors.ts'
import { offersOf, type Offer } from '../actions/trading.ts'
import type { Wait } from '../client/waiter.ts'
import { Screen } from './screen.ts'
import type { Stack } from '../state/inventory.ts'

/** A villager or a wandering trader. */
export class TradingScreen extends Screen {
  readonly slots = TRADE

  /** What it sells for what. */
  get offers (): Offer[] { return offersOf(this.client.state) }

  /** Buys: `offer` is an index of `offers`. */
  buy ({ offer: index, times = 1, ...limit }: Wait & { offer: number, times?: number }): Promise<Stack> {
    return this.inTurn(limit, async wait => {
      const offer = this.offers[index]
      if (!offer) throw new ActionError('not_possible', `The villager has no offer ${index}`)
      for (const { name, place, count } of offer.buy) await this.put(name, place, count * times, wait)
      return await this.toEmpty(to => this.act('buy', { offer: index, times, to }, wait))
    })
  }
}
