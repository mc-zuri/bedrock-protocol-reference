import { CARTOGRAPHY } from '../actions/slots.ts'
import { Screen } from './screen.ts'
import type { Match, Place } from '../state/inventory.ts'

export class CartographyScreen extends Screen {
  /** Works on a map, or makes an empty one of paper; with a compass it shows where the player is. */
  async draw ({ item, additional, name = '' }: { item: Match, additional?: Match | undefined, name?: string }): Promise<Place> {
    await this.put(item, CARTOGRAPHY.input, 1)
    if (additional) await this.put(additional, CARTOGRAPHY.additional, 1)
    return await this.toEmpty(to => this.act('drawMap', { name, to }))
  }
}
