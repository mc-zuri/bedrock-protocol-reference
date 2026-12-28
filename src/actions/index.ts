// One request each, made from the state: what the items are in, and what the server has offered.
import type { Build } from './action.ts'
import { combineInAnvil } from './anvil.ts'
import { payBeacon } from './beacon.ts'
import { emptyBundle, fillBundle } from './bundle.ts'
import { clickSlot, sendHome, sendTo, useNumberKey } from './click.ts'
import { drawMap } from './cartography.ts'
import { craftFromBook, craftFromGrid } from './craft.ts'
import { createItem } from './creative.ts'
import { enchantItem } from './enchanting.ts'
import { grind } from './grindstone.ts'
import { applyPattern } from './loom.ts'
import { destroy, drop, move, putBack, swap } from './move.ts'
import { smithItem } from './smithing.ts'
import { cutStone } from './stonecutter.ts'
import { buy, payIn } from './trading.ts'
import { Draft } from '../state/draft.ts'
import type { ClientState } from '../state/state.ts'

export type { Build, To } from './action.ts'
export * from './slots.ts'
export { allocate } from './craft.ts'
export { offersOf, type Offer } from './trading.ts'

export const actions = {
  clickSlot, sendHome, sendTo, useNumberKey, move, swap, drop, putBack, destroy, craftFromBook, craftFromGrid, createItem, combineInAnvil, drawMap, enchantItem, grind, applyPattern, smithItem, cutStone, payBeacon, buy, payIn, fillBundle, emptyBundle
}

export type ActionName = keyof typeof actions
export type ActionArgs<Name extends ActionName> = (typeof actions)[Name] extends Build<infer Args> ? Args : never

/** The request that an action is in a state. The state stays as it is. */
export function draftOf<Name extends ActionName> (name: Name, args: ActionArgs<Name>, state: ClientState): Draft {
  const draft = new Draft(state)
  const build = actions[name] as Build<ActionArgs<Name>>
  build(draft, args)
  return draft
}
