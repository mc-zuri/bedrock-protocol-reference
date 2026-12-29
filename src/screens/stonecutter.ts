import { ActionError } from '../errors.ts'
import { STONECUTTER } from '../actions/slots.ts'
import type { Wait } from '../client/waiter.ts'
import type { Item } from '../protocol/items.ts'
import { Screen } from './screen.ts'
import { itemTest, type Match, type Stack } from '../state/inventory.ts'
import { recipeFor, stoneRecipes, type Recipe } from '../state/recipes.ts'

export class StonecutterScreen extends Screen {
  readonly slots = STONECUTTER

  /** Cuts stone into `result`, a name or an item: old slabs and stairs differ in the metadata only. */
  cut ({ item, result, times = 1, ...limit }: Wait & { item: Match, result: Match, times?: number }): Promise<Stack> {
    return this.inTurn(limit, async wait => {
      await this.putInput(item, times, wait)
      return await this.takeResult({ result, times, ...wait })
    })
  }

  // By hand

  get input (): Item | undefined { return this.at(STONECUTTER.input) }
  putInput (match: Match, count?: number, limit?: Wait): Promise<number> { return this.put(match, STONECUTTER.input, count, limit) }
  takeInput (count?: number, limit?: Wait): Promise<Stack> { return this.take(STONECUTTER.input, count, limit) }
  /** What can be cut of the stone that is in it. */
  get recipes (): Recipe[] { return stoneRecipes(this.client.state, this.input) }
  /** Cuts the stone that is in it, so many times, and takes what comes out. */
  takeResult ({ result, times = 1, ...limit }: Wait & { result: Match, times?: number }): Promise<Stack> {
    return this.inTurn(limit, async wait => {
      const { input, client: { state } } = this
      if (!input) throw new ActionError('not_possible', 'The stonecutter is empty')
      const { id } = recipeFor(state, 'stonecutter', [input], itemTest(result)), each = state.globals.version.repeats.has('craft_recipe') ? times : 1
      return await this.toEmpty(async to => {
        for (let done = 0; done < times; done += each) await this.act('cutStone', { recipe: id, times: each, to }, wait)
      })
    })
  }
}
