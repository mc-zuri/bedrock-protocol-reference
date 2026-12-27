import type { Build } from './action.ts'
import type { Item } from '../protocol/items.ts'
import { numberIn } from '../protocol/nbt.ts'
import type { Draft } from '../state/draft.ts'
import { CURSOR, type Place } from '../state/inventory.ts'

/** What a bundle holds: 64 of what stacks to 64, 4 of what stacks to 16. */
const SPACE = 64
/** A bundle in a bundle takes this much, and as much as it has in it. */
const EMPTY_BUNDLE = 4

export const isBundle = (item: Item | undefined): boolean => item !== undefined && /(^|_)bundle$/.test(item.name)

/** The slots of a bundle, by the id that the server has given it. */
function slotsOf ({ nbt }: Item): Place[] {
  const dynamicId = numberIn(nbt?.value['bundle_id']) ?? 0
  return Array.from({ length: SPACE }, (_, slot) => ({ container: 'dynamic', slot, dynamicId }))
}

function weightOf (draft: Draft, item: Item): number {
  return isBundle(item) ? EMPTY_BUNDLE + filled(draft, item) : SPACE / draft.state.globals.items.stackSize(item.name)
}

const filled = (draft: Draft, bundle: Item): number =>
  slotsOf(bundle).map(draft.at).reduce((sum, item) => sum + (item ? item.count * weightOf(draft, item) : 0), 0)

/** Puts as much of a stack into a bundle as there is room for; nothing when it is full. */
export const fillBundle: Build<{ bundle: Place, from: Place }> = (draft, { bundle: at, from }) => {
  const bundle = draft.need(at), item = draft.need(from), empty = slotsOf(bundle).find(slot => !draft.at(slot))
  const count = Math.min(item.count, Math.floor((SPACE - filled(draft, bundle)) / weightOf(draft, item)))
  if (empty && count > 0) draft.move(from, empty, count, 'take')
}

/** Takes the last stack out of a bundle, onto the cursor. */
export const emptyBundle: Build<{ bundle: Place }> = (draft, { bundle }) => {
  const last = slotsOf(draft.need(bundle)).findLast(slot => draft.at(slot))
  if (last) draft.move(last, CURSOR)
}
