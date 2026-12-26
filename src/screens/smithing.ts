import { SMITHING } from '../actions/slots.ts'
import { Screen } from './screen.ts'
import type { Match, Place } from '../state/inventory.ts'

export class SmithingScreen extends Screen {
  /** Upgrades an item, or trims armor. The template is needed from 1.20. */
  async smith ({ item, material, template }: { item: Match, material: Match, template?: Match | undefined }): Promise<Place> {
    if (template) await this.put(template, SMITHING.template, 1)
    await this.put(item, SMITHING.input, 1)
    await this.put(material, SMITHING.material, 1)
    return await this.toEmpty(to => this.act('smithItem', { to }))
  }
}
