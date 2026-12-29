import { ANVIL } from '../actions/slots.ts'
import type { Wait } from '../client/waiter.ts'
import { Screen } from './screen.ts'
import type { Match, Stack } from '../state/inventory.ts'

export class AnvilScreen extends Screen {
  readonly slots = ANVIL

  /** Repairs an item with a material or another item, or combines it with an enchanted book; `name` renames it. */
  combine ({ item, material, count = 1, name, ...limit }: Wait & { item: Match, material?: Match | undefined, count?: number, name?: string | undefined }): Promise<Stack> {
    return this.inTurn(limit, async wait => {
      await this.put(item, ANVIL.input, undefined, wait)
      if (material) await this.put(material, ANVIL.material, count, wait)
      return await this.toEmpty(to => this.act('combineInAnvil', { count: material ? count : 0, name, to }, wait))
    })
  }
}
