import type { WindowArea } from '../containers.ts'
import type { WindowId } from '@bedrock-reference/core'
import type { State } from '../state.ts'

/** By the name and by the number of the window: an inventory_transaction has the number. */
const AREAS: Partial<Record<WindowId, WindowArea>> = {
  inventory: 'inventory', offhand: 'offhand', armor: 'armor', ui: 'ui', 0: 'inventory', 119: 'offhand', 120: 'armor', 124: 'ui'
}

/** The part of the inventory that a window's slots are; undefined for a window that is not open. */
export const areaOf = (window: WindowId | undefined, state: State): WindowArea | undefined =>
  window === undefined ? undefined : AREAS[window] ?? (window === state.window?.id ? 'open' : undefined)
