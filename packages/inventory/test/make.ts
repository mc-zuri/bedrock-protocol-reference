import { draftOf, type ActionArgs, type ActionName } from '../src/actions/index.ts'
import type { Draft } from '../src/draft.ts'
import { Inventory, own, slotKey, type Place } from '../src/inventory.ts'
import type { Item, ItemLike } from '../src/items.ts'
import { compoundsIn, numberIn, root, type Tagged } from '@bedrock-reference/core/nbt'
import { createState, type State } from '../src/state.ts'
import { contextOf } from './fake.ts'

export interface Made { draft: Draft, /** in the player's first slot */ result: Item | undefined, tags: Tagged, types: string[] }

/** The request of an action with these items in the slots; the stacks are 100, 101... */
export function make<Name extends ActionName> (name: Name, args: ActionArgs<Name>, items: Array<[Place, ItemLike]>, { version = '1.21.42', ...known }: Partial<State> & { version?: string } = {}): Made {
  const inventory = new Inventory(items.map(([place, item], i) => [slotKey(place), { metadata: 0, stackId: 100 + i, ...item }]))
  const draft = draftOf(name, args, createState({ ...known, inventory }), contextOf(version))
  const result = draft.at(own(0))
  return { draft, result, tags: result?.nbt?.value ?? {}, types: draft.actions.map(a => a.type) }
}

export const sword = (tags?: Tagged): ItemLike => ({ name: 'iron_sword', count: 1, ...(tags && { nbt: root(tags) }) })
/** The ids of the enchantments. */
export const enchantments = (tags: Tagged | undefined): Array<number | undefined> => compoundsIn(tags?.['ench']).map(({ id }) => numberIn(id))
