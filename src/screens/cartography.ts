import { CARTOGRAPHY } from '../actions/slots.ts'
import type { Wait } from '../client/waiter.ts'
import { Screen } from './screen.ts'
import type { Match, Stack } from '../state/inventory.ts'

export class CartographyScreen extends Screen {
  readonly slots = CARTOGRAPHY

  /** Works on a map, or makes an empty one of paper; with a compass it shows where the player is. */
  draw ({ item, additional, name = '', ...limit }: Wait & { item: Match, additional?: Match | undefined, name?: string }): Promise<Stack> {
    return this.inTurn(limit, async wait => {
      await this.put(item, CARTOGRAPHY.input, 1, wait)
      if (additional) await this.put(additional, CARTOGRAPHY.additional, 1, wait)
      return await this.toEmpty(to => this.act('drawMap', { name, to }, wait))
    })
  }
}
