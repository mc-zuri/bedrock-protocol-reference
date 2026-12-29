import { levelsFor, materialsUsed } from '../actions/anvil.ts'
import { ANVIL } from '../actions/slots.ts'
import type { Wait } from '../client/waiter.ts'
import type { Item } from '../protocol/items.ts'
import { Screen } from './screen.ts'
import { Draft } from '../state/draft.ts'
import type { Match, Stack } from '../state/inventory.ts'

export class AnvilScreen extends Screen {
  readonly slots = ANVIL

  /** Repairs an item with a material or another item, or combines it with an enchanted book; `name` renames it. */
  combine ({ item, material, count = 1, name, ...limit }: Wait & { item: Match, material?: Match | undefined, count?: number, name?: string | undefined }): Promise<Stack> {
    return this.inTurn(limit, async wait => {
      await this.putInput(item, undefined, wait)
      if (material) await this.putMaterial(material, count, wait)
      return await this.takeResult({ name, ...wait })
    })
  }

  // By hand

  get input (): Item | undefined { return this.at(ANVIL.input) }
  putInput (match: Match, count?: number, limit?: Wait): Promise<number> { return this.put(match, ANVIL.input, count, limit) }
  takeInput (count?: number, limit?: Wait): Promise<Stack> { return this.take(ANVIL.input, count, limit) }
  get material (): Item | undefined { return this.at(ANVIL.material) }
  putMaterial (match: Match, count?: number, limit?: Wait): Promise<number> { return this.put(match, ANVIL.material, count, limit) }
  takeMaterial (count?: number, limit?: Wait): Promise<Stack> { return this.take(ANVIL.material, count, limit) }
  /** The levels that it costs, also with a new name; undefined when the client can not say it: for enchantments, and with nothing in it. */
  cost (name?: string): number | undefined { return this.input && levelsFor(new Draft(this.client.state), name !== undefined) }
  /** Takes what the anvil makes of what is in it, with a new name if one is given. */
  takeResult ({ name, ...limit }: Wait & { name?: string | undefined } = {}): Promise<Stack> {
    return this.inTurn(limit, wait => this.toEmpty(to => this.act('combineInAnvil', { count: this.input ? materialsUsed(new Draft(this.client.state)) : 0, name, to }, wait)))
  }
}
