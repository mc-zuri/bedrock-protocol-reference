// What the mouse does to a slot, as the vanilla client has it.
import type { Build } from './action.ts'
import type { Item } from '../protocol/items.ts'
import { sameItem, type Draft } from '../state/draft.ts'
import { hasItemTag } from '../state/item-tags.ts'
import { CURSOR, slotKey, type Place } from '../state/inventory.ts'

export type Button = 'left' | 'right'

/** The slots that hold one item, whatever its stack is. */
const SINGLE = /^(armor|horse_equip|beacon_payment|enchanting_input|brewing_result)$/

const WORN = [/_helmet$|_head$|_skull$|^skull$|^carved_pumpkin$/, /_chestplate$|^elytra$/, /_leggings$/, /_boots$/]
const IN_OFFHAND = /^(shield|.*arrow|totem_of_undying|filled_map|empty_map|firework_rocket|nautilus_shell)$/

/** Whether the screen lets an item into a slot. */
export function accepts ({ container, slot }: Place, { name }: Item): boolean {
  switch (container) {
    case 'armor': return WORN[slot]?.test(name) ?? true
    case 'offhand': return IN_OFFHAND.test(name)
    case 'smithing_table_template': return name.endsWith('_smithing_template')
    case 'smithing_table_input': return name.startsWith('diamond_') || hasItemTag(name, 'trimmable_armors')
    case 'smithing_table_material': return hasItemTag(name, 'trim_materials')
    default: return true
  }
}

/** How many more of an item a slot can hold. */
export function room (draft: Draft, at: Place, item: Item): number {
  const size = SINGLE.test(at.container) ? 1 : draft.state.globals.items.stackSize(item.name)
  return size - (draft.at(at)?.count ?? 0)
}

/**
 * Left takes all, puts all down, or swaps; right takes half, the bigger one, or puts one down.
 * A full stack changes places with fewer of the same. It does nothing where nothing can be done: the draft has no actions.
 */
export const clickSlot: Build<{ at: Place, button?: Button }> = (draft, { at, button = 'left' }) => {
  const held = draft.at(CURSOR), there = draft.at(at), right = button === 'right'
  if (!held) {
    if (there) draft.move(at, CURSOR, right ? Math.ceil(there.count / 2) : there.count)
  } else if (at.container === 'furnace_output') { // only gives
    const count = there && sameItem(there, held) ? Math.min(right ? Math.ceil(there.count / 2) : there.count, room(draft, CURSOR, held)) : 0
    if (count > 0) draft.move(at, CURSOR, count)
  } else if (!accepts(at, held)) return
  else if (there && !sameItem(there, held)) draft.swap(CURSOR, at)
  else {
    const count = Math.min(right ? 1 : held.count, room(draft, at, held))
    if (count > 0) draft.move(CURSOR, at, count)
    else if (there && there.count !== held.count) draft.swap(CURSOR, at)
  }
}

/** Sends the stack in a slot of the screen to the player's slots, as far as they have room. */
export const sendHome: Build<{ from: Place }> = (draft, { from }) => { draft.putBack(from, { drops: false }) }

/** Moves as much of a stack as goes into one of the slots: the first with the same item, or the first empty one. */
export const sendTo: Build<{ from: Place, to: Place[] }> = (draft, { from, to }) => {
  const item = draft.at(from)
  if (!item) return
  const free = to.filter(at => accepts(at, item) && room(draft, at, item) > 0)
  const at = free.find(place => { const there = draft.at(place); return there && sameItem(there, item) }) ?? free.find(place => !draft.at(place))
  if (at) draft.move(from, at, Math.min(item.count, room(draft, at, item)))
}

/** A number key over a slot: what is in it and in the slot of the hotbar change places. What is on the cursor only goes into an empty one. */
export const useNumberKey: Build<{ at: Place, hotbar: Place }> = (draft, { at, hotbar }) => {
  const held = draft.at(CURSOR), there = draft.at(at), kept = draft.at(hotbar)
  if (held) { if (!kept) draft.move(CURSOR, hotbar, held.count, 'place'); return }
  if (slotKey(at) === slotKey(hotbar)) return
  if (there && (!kept || sameItem(there, kept))) {
    const count = Math.min(there.count, room(draft, hotbar, there))
    if (count > 0) draft.move(at, hotbar, count)
  } else if (kept && accepts(at, kept)) {
    if (!there) draft.move(hotbar, at, Math.min(kept.count, room(draft, at, kept)))
    else if (kept.count <= room(draft, at, kept) + there.count) draft.swap(at, hotbar)
  }
}
