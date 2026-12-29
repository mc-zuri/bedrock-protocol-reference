import { CARTOGRAPHY } from '../actions/slots.ts'
import type { Wait } from '../client/waiter.ts'
import type { Item } from '../protocol/items.ts'
import { Screen } from './screen.ts'
import type { Match, Stack } from '../state/inventory.ts'

export class CartographyScreen extends Screen {
  readonly slots = CARTOGRAPHY

  /** Works on a map, or makes an empty one of paper; with a compass it shows where the player is. */
  draw ({ item, additional, name, ...limit }: Wait & { item: Match, additional?: Match | undefined, name?: string | undefined }): Promise<Stack> {
    return this.inTurn(limit, async wait => {
      await this.putInput(item, 1, wait)
      if (additional) await this.putAdditional(additional, 1, wait)
      return await this.takeResult({ name, ...wait })
    })
  }

  // By hand

  get input (): Item | undefined { return this.at(CARTOGRAPHY.input) }
  putInput (match: Match, count?: number, limit?: Wait): Promise<number> { return this.put(match, CARTOGRAPHY.input, count, limit) }
  takeInput (count?: number, limit?: Wait): Promise<Stack> { return this.take(CARTOGRAPHY.input, count, limit) }
  get additional (): Item | undefined { return this.at(CARTOGRAPHY.additional) }
  putAdditional (match: Match, count?: number, limit?: Wait): Promise<number> { return this.put(match, CARTOGRAPHY.additional, count, limit) }
  takeAdditional (count?: number, limit?: Wait): Promise<Stack> { return this.take(CARTOGRAPHY.additional, count, limit) }
  /** Takes the map that the table makes of what is in it. */
  takeResult ({ name = '', ...limit }: Wait & { name?: string | undefined } = {}): Promise<Stack> { return this.inTurn(limit, wait => this.toEmpty(to => this.act('drawMap', { name, to }, wait))) }
}
