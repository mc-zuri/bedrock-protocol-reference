import { TRADE } from '../actions/slots.ts'
import { ActionError } from '../errors.ts'
import { offersOf, type Offer } from '../actions/trading.ts'
import type { Wait } from '../client/waiter.ts'
import type { Item } from '../protocol/items.ts'
import { Screen } from './screen.ts'
import { itemTest, type Match, type Stack } from '../state/inventory.ts'
import { labelOf } from '../state/match.ts'

/** Which one: an index of `offers`, or what is sold. */
export interface Trade { offer: number | Match, times?: number }

/** A villager or a wandering trader. */
export class TradingScreen extends Screen {
  readonly slots = TRADE

  /** What it sells for what. */
  get offers (): Offer[] { return offersOf(this.client.state) }

  /** Pays and buys: `buy({ offer: 'bread', times: 2 })`. */
  buy ({ offer, times = 1, ...limit }: Wait & Trade): Promise<Stack> {
    return this.inTurn(limit, async wait => {
      const index = this.indexOf(offer)
      for (const { name, place, count } of this.offers[index]!.buy) await this.put(name, place, count * times, wait)
      return await this.takeResult({ offer: index, times, ...wait })
    })
  }

  // By hand

  /** The first price. */
  get first (): Item | undefined { return this.at(TRADE.first) }
  putFirst (match: Match, count?: number, limit?: Wait): Promise<number> { return this.put(match, TRADE.first, count, limit) }
  takeFirst (count?: number, limit?: Wait): Promise<Stack> { return this.take(TRADE.first, count, limit) }
  /** The second price, which only some offers have. */
  get second (): Item | undefined { return this.at(TRADE.second) }
  putSecond (match: Match, count?: number, limit?: Wait): Promise<number> { return this.put(match, TRADE.second, count, limit) }
  takeSecond (count?: number, limit?: Wait): Promise<Stack> { return this.take(TRADE.second, count, limit) }
  /** Buys with what is in the two slots. */
  takeResult ({ offer, times = 1, ...limit }: Wait & Trade): Promise<Stack> {
    return this.inTurn(limit, async wait => { const index = this.indexOf(offer); return await this.toEmpty(to => this.act('buy', { offer: index, times, to }, wait)) })
  }

  private indexOf (offer: number | Match): number {
    const { offers } = this, index = typeof offer === 'number' ? offer : offers.findIndex(({ sell }) => itemTest(offer)({ metadata: 0, stackId: 0, ...sell }))
    if (!offers[index]) throw new ActionError('not_possible', `The villager has no offer ${typeof offer === 'number' ? offer : labelOf(offer)}`)
    return index
  }
}
