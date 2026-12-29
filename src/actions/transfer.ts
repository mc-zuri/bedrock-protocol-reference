// Which stacks go where, when so many items go from some slots to others.
import type { Item, ItemCodec } from '../protocol/items.ts'
import { sameItem } from '../state/draft.ts'
import { slotKey, type Place, type Stack } from '../state/inventory.ts'

export interface Transfer { from: Place, to: Place, count: number }

/** Fills the stacks of the same item first, and then the empty slots, in the order that they are given. It leaves out what there is no room for. */
export function transfers (stacks: readonly Stack[], slots: readonly Place[], at: (place: Place) => Item | undefined, items: ItemCodec, count = Infinity): Transfer[] {
  const there = new Map(slots.map(place => [slotKey(place), at(place)])), moves: Transfer[] = []
  let left = count
  for (const { place: from, item } of stacks) {
    const size = items.stackSize(item.name), begun = slots.filter(slot => { const has = there.get(slotKey(slot)); return has && sameItem(has, item) })
    let rest = Math.min(item.count, left)
    for (const to of [...begun, ...slots.filter(slot => !there.get(slotKey(slot)))]) {
      const has = there.get(slotKey(to))?.count ?? 0, some = Math.min(rest, size - has)
      if (some <= 0) continue
      moves.push({ from, to, count: some })
      there.set(slotKey(to), { ...item, count: has + some })
      rest -= some
      left -= some
    }
  }
  return moves
}
