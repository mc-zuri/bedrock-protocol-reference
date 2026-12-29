import { FURNACE, furnaceInput } from '../actions/slots.ts'
import type { Wait } from '../client/waiter.ts'
import { Screen } from './screen.ts'
import type { Match, Place } from '../state/inventory.ts'

/** How long a furnace needs for an item, and time to spare: in ticks. */
const SMELTING = 200, SPARE = 100

/** A furnace, a blast furnace or a smoker. */
export class FurnaceScreen extends Screen {
  /** Puts an item and its fuel in, and takes the result when all of it is done. */
  smelt ({ item, fuel, count = 1, ...limit }: Wait & { item: Match, fuel?: Match | undefined, count?: number }): Promise<Place> {
    return this.inTurn(limit, async wait => {
      if (fuel) await this.put(fuel, FURNACE.fuel, 1, wait)
      await this.put(item, furnaceInput(this.window.type), count, wait)
      await this.client.until(() => this.at(FURNACE.output)?.count === count, 'the furnace', { ...wait, ticks: wait.ticks ?? SMELTING * count + SPARE })
      return await this.take(FURNACE.output, wait)
    })
  }
}
