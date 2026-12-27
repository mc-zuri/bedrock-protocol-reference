// What the mouse does to a slot, as the vanilla client has it.
import type { Build } from './action.ts'
import type { Item } from '../protocol/items.ts'
import { sameItem, type Draft } from '../state/draft.ts'
import { CURSOR, type Place } from '../state/inventory.ts'

export type Button = 'left' | 'right'

/** The slots that hold one item, whatever its stack is. */
const SINGLE = /^(armor|horse_equip|beacon_payment|enchanting_input|brewing_result)$/

/** How many more of an item a slot can hold. */
function room (draft: Draft, at: Place, item: Item): number {
  const size = SINGLE.test(at.container) ? 1 : draft.state.globals.items.stackSize(item.name)
  return size - (draft.at(at)?.count ?? 0)
}

/**
 * Left takes all, puts all down, or swaps; right takes half, the bigger one, or puts one down.
 * It does nothing where nothing can be done: the draft has no actions.
 */
export const clickSlot: Build<{ at: Place, button?: Button }> = (draft, { at, button = 'left' }) => {
  const held = draft.at(CURSOR), there = draft.at(at), right = button === 'right'
  if (!held) {
    if (there) draft.move(at, CURSOR, right ? Math.ceil(there.count / 2) : there.count)
  } else if (there && !sameItem(there, held)) draft.swap(CURSOR, at)
  else {
    const count = Math.min(right ? 1 : held.count, room(draft, at, held))
    if (count > 0) draft.move(CURSOR, at, count)
  }
}

/** Sends the stack in a slot of the screen to the player's slots, as far as they have room. */
export const sendHome: Build<{ from: Place }> = (draft, { from }) => { draft.putBack(from, { drops: false }) }
