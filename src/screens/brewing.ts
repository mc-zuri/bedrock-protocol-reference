import { BREWING } from '../actions/slots.ts'
import { ActionError } from '../errors.ts'
import { BrewingProperty, type BrewingBottleCount } from '../protocol/enums.ts'
import type { Item } from '../protocol/items.ts'
import type { Wait } from '../client/waiter.ts'
import { Screen } from './screen.ts'
import type { Match, Place, Stack } from '../state/inventory.ts'

/** How long a stand needs for its potions, with time to spare: in ticks. */
const BREWING_TIME = 500

export class BrewingScreen extends Screen {
  readonly slots = BREWING

  /** Fills the stand, waits until the potions have changed and takes them. It takes fuel only when there is none. */
  brew ({ ingredient, bottle, bottles = 1, fuel = 'blaze_powder', ...limit }: Wait & { ingredient: Match, bottle: Match, bottles?: BrewingBottleCount, fuel?: Match }): Promise<Stack[]> {
    return this.inTurn(limit, async wait => {
      const used = Array.from({ length: bottles }, (_, i) => i)
      for (const i of used) await this.putBottle(bottle, i, wait)
      if (!this.charges && !this.fuel) await this.putFuel(fuel, 1, wait)
      const kinds = () => this.bottles.map(item => item && `${item.name} ${item.metadata}`), before = kinds()
      await this.putIngredient(ingredient, 1, wait)
      await this.client.until(() => { const now = kinds(); return used.every(i => now[i] && now[i] !== before[i]) }, 'the brewing stand', { ...wait, ticks: wait.ticks ?? BREWING_TIME })
      const taken: Stack[] = []
      for (const i of used) taken.push(await this.takeBottle(i, wait))
      return taken
    })
  }

  // By hand: a bottle is 0, 1 or 2

  get ingredient (): Item | undefined { return this.at(BREWING.ingredient) }
  putIngredient (match: Match, count?: number, limit?: Wait): Promise<number> { return this.put(match, BREWING.ingredient, count, limit) }
  takeIngredient (count?: number, limit?: Wait): Promise<Stack> { return this.take(BREWING.ingredient, count, limit) }
  get fuel (): Item | undefined { return this.at(BREWING.fuel) }
  putFuel (match: Match, count?: number, limit?: Wait): Promise<number> { return this.put(match, BREWING.fuel, count, limit) }
  takeFuel (count?: number, limit?: Wait): Promise<Stack> { return this.take(BREWING.fuel, count, limit) }
  get bottles (): Array<Item | undefined> { return BREWING.bottles.map(place => this.at(place)) }
  putBottle (match: Match, bottle: number, limit?: Wait): Promise<number> { return this.put(match, this.bottle(bottle), 1, limit) }
  takeBottle (bottle: number, limit?: Wait): Promise<Stack> { return this.take(this.bottle(bottle), undefined, limit) }
  /** How often it can still brew without new fuel: up to 20. */
  get charges (): number { return this.window.data[BrewingProperty.FuelAmount] ?? 0 }
  /** The ticks until the potions are done; 0 when it does not brew. */
  get timeLeft (): number { return this.window.data[BrewingProperty.BrewTime] ?? 0 }

  private bottle (bottle: number): Place {
    const place = BREWING.bottles[bottle]
    if (!place) throw new ActionError('not_possible', `The stand has the bottles 0, 1 and 2, not ${bottle}`)
    return place
  }
}
