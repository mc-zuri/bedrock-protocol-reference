import { BREWING } from '../actions/slots.ts'
import type { BrewingBottleCount } from '../protocol/enums.ts'
import type { Wait } from '../client/waiter.ts'
import { Screen } from './screen.ts'
import type { Match, Place, Stack } from '../state/inventory.ts'

/** How long a stand needs for its potions, with time to spare: in ticks. */
const BREWING_TIME = 500

export class BrewingScreen extends Screen {
  readonly slots = BREWING

  /** Fills the stand, waits until the potions have changed and takes them. */
  brew ({ ingredient, bottle, bottles = 1, fuel = 'blaze_powder', ...limit }: Wait & { ingredient: Match, bottle: Match, bottles?: BrewingBottleCount, fuel?: Match }): Promise<Stack[]> {
    return this.inTurn(limit, async wait => {
      const used = BREWING.bottles.slice(0, bottles)
      for (const place of used) await this.put(bottle, place, 1, wait)
      await this.put(fuel, BREWING.fuel, 1, wait)
      const kind = (place: Place) => { const item = this.at(place); return item && `${item.name} ${item.metadata}` }
      const before = used.map(kind)
      await this.put(ingredient, BREWING.ingredient, 1, wait)
      await this.client.until(() => used.every((place, i) => { const now = kind(place); return now && now !== before[i] }), 'the brewing stand', { ...wait, ticks: wait.ticks ?? BREWING_TIME })
      const taken: Stack[] = []
      for (const place of used) taken.push(await this.take(place, wait))
      return taken
    })
  }
}
