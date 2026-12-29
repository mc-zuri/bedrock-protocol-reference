import { SMITHING } from '../actions/slots.ts'
import type { Wait } from '../client/waiter.ts'
import { Screen } from './screen.ts'
import type { Match, Place } from '../state/inventory.ts'

export class SmithingScreen extends Screen {
  /** Upgrades an item, or trims armor. The template is needed from 1.20. */
  smith ({ item, material, template, ...limit }: Wait & { item: Match, material: Match, template?: Match | undefined }): Promise<Place> {
    return this.inTurn(limit, async wait => {
      if (template) await this.put(template, SMITHING.template, 1, wait)
      await this.put(item, SMITHING.input, 1, wait)
      await this.put(material, SMITHING.material, 1, wait)
      return await this.toEmpty(to => this.act('smithItem', { to }, wait))
    })
  }
}
