import { GRINDSTONE } from '../actions/slots.ts'
import { Screen } from './screen.ts'
import type { Match, Place } from '../state/inventory.ts'

export class GrindstoneScreen extends Screen {
  /** Takes the enchantments off an item, or repairs it with another one. */
  async grind ({ item, additional }: { item: Match, additional?: Match | undefined }): Promise<Place> {
    await this.put(item, GRINDSTONE.input, 1)
    if (additional) await this.put(additional, GRINDSTONE.additional, 1)
    return await this.toEmpty(to => this.act('grind', { to }))
  }
}
