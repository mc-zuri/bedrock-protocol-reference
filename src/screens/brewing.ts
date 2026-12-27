import { BREWING } from '../actions/slots.ts'
import type { BrewingBottleCount } from '../protocol/enums.ts'
import { Screen } from './screen.ts'
import type { Match, Place } from '../state/inventory.ts'

/** How long a stand needs for its potions, with time to spare: in ticks. */
const BREWING_TIME = 500

export class BrewingScreen extends Screen {
  /** Fills the stand, waits until the potions have changed and takes them. */
  async brew ({ ingredient, bottle, bottles = 1, fuel = 'blaze_powder', limit = BREWING_TIME }: { ingredient: Match, bottle: Match, bottles?: BrewingBottleCount, fuel?: Match, limit?: number }): Promise<Place[]> {
    const used = BREWING.bottles.slice(0, bottles)
    for (const place of used) await this.put(bottle, place, 1)
    await this.put(fuel, BREWING.fuel, 1)
    const kind = (place: Place) => { const item = this.at(place); return item && `${item.name} ${item.metadata}` }
    const before = used.map(kind)
    await this.put(ingredient, BREWING.ingredient, 1)
    await this.client.until(() => used.every((place, i) => { const now = kind(place); return now && now !== before[i] }), 'the brewing stand', limit)
    const taken: Place[] = []
    for (const place of used) taken.push(await this.take(place))
    return taken
  }
}
