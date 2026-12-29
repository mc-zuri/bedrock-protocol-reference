import { GRINDSTONE } from '../actions/slots.ts'
import type { Wait } from '../client/waiter.ts'
import type { Item } from '../protocol/items.ts'
import { Screen } from './screen.ts'
import type { Match, Stack } from '../state/inventory.ts'

export class GrindstoneScreen extends Screen {
  readonly slots = GRINDSTONE

  /** Takes the enchantments off an item, or repairs it with another one. */
  grind ({ item, additional, ...limit }: Wait & { item: Match, additional?: Match | undefined }): Promise<Stack> {
    return this.inTurn(limit, async wait => {
      await this.putInput(item, wait)
      if (additional) await this.putAdditional(additional, wait)
      return await this.takeResult(wait)
    })
  }

  // By hand

  get input (): Item | undefined { return this.at(GRINDSTONE.input) }
  putInput (match: Match, limit?: Wait): Promise<number> { return this.put(match, GRINDSTONE.input, 1, limit) }
  takeInput (limit?: Wait): Promise<Stack> { return this.take(GRINDSTONE.input, undefined, limit) }
  get additional (): Item | undefined { return this.at(GRINDSTONE.additional) }
  putAdditional (match: Match, limit?: Wait): Promise<number> { return this.put(match, GRINDSTONE.additional, 1, limit) }
  takeAdditional (limit?: Wait): Promise<Stack> { return this.take(GRINDSTONE.additional, undefined, limit) }
  /** Takes what the grindstone makes of what is in it. */
  takeResult (limit: Wait = {}): Promise<Stack> { return this.inTurn(limit, wait => this.toEmpty(to => this.act('grind', { to }, wait))) }
}
