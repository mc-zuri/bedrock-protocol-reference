import { GRINDSTONE } from '../actions/slots.ts'
import type { Wait } from '../client/waiter.ts'
import { Screen } from './screen.ts'
import type { Match, Stack } from '../state/inventory.ts'

export class GrindstoneScreen extends Screen {
  readonly slots = GRINDSTONE

  /** Takes the enchantments off an item, or repairs it with another one. */
  grind ({ item, additional, ...limit }: Wait & { item: Match, additional?: Match | undefined }): Promise<Stack> {
    return this.inTurn(limit, async wait => {
      await this.put(item, GRINDSTONE.input, 1, wait)
      if (additional) await this.put(additional, GRINDSTONE.additional, 1, wait)
      return await this.toEmpty(to => this.act('grind', { to }, wait))
    })
  }
}
