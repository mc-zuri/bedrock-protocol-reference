import { STONECUTTER } from '../actions/slots.ts'
import { shortName } from '../protocol/items.ts'
import { Screen } from './screen.ts'
import type { Match, Place } from '../state/inventory.ts'
import { recipeFor } from '../state/recipes.ts'

export class StonecutterScreen extends Screen {
  /** Cuts stone into `result`, a name or an item: old slabs and stairs differ in the metadata only. */
  async cut ({ item, result, times = 1 }: { item: Match, result: Match, times?: number }): Promise<Place> {
    const { state } = this.client
    await this.put(item, STONECUTTER.input, times)
    const input = this.at(STONECUTTER.input)
    if (!input) throw new Error('The stonecutter is empty')
    const { id } = recipeFor(state, 'stonecutter', [input], typeof result === 'string' ? i => i.name === shortName(result) : result)
    const each = state.globals.version.repeats.has('craft_recipe') ? times : 1
    return await this.toEmpty(async to => {
      for (let done = 0; done < times; done += each) await this.act('cutStone', { recipe: id, times: each, to })
    })
  }
}
