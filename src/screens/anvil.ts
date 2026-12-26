import { ANVIL } from '../actions/slots.ts'
import { Screen } from './screen.ts'
import type { Match, Place } from '../state/inventory.ts'

export class AnvilScreen extends Screen {
  /** Repairs an item with a material or another item, or combines it with an enchanted book; `name` renames it. */
  async combine ({ item, material, count = 1, name }: { item: Match, material?: Match | undefined, count?: number, name?: string | undefined }): Promise<Place> {
    await this.put(item, ANVIL.input)
    if (material) await this.put(material, ANVIL.material, count)
    return await this.toEmpty(to => this.act('combineInAnvil', { count: material ? count : 0, name, to }))
  }
}
