import { FURNACE, furnaceInput } from '../actions/slots.ts'
import { Screen } from './screen.ts'
import type { Match, Place } from '../state/inventory.ts'

/** How long a furnace needs for an item, and time to spare: in ticks. */
const SMELTING = 200, SPARE = 100

/** A furnace, a blast furnace or a smoker. */
export class FurnaceScreen extends Screen {
  /** Puts an item and its fuel in, and takes the result when all of it is done. */
  async smelt ({ item, fuel, count = 1, limit = SMELTING * count + SPARE }: { item: Match, fuel?: Match | undefined, count?: number, limit?: number }): Promise<Place> {
    if (fuel) await this.put(fuel, FURNACE.fuel, 1)
    await this.put(item, furnaceInput(this.window.type), count)
    await this.client.until(() => this.at(FURNACE.output)?.count === count, 'the furnace', limit)
    return await this.take(FURNACE.output)
  }
}
