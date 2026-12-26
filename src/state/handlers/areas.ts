import type { WindowArea } from '../../protocol/containers.ts'
import type { WindowId } from '../../protocol/packets.ts'
import type { ClientState } from '../state.ts'

/** By the name and by the number of the window: an inventory_transaction has the number. */
const AREAS: Partial<Record<WindowId, WindowArea>> = {
  inventory: 'inventory', offhand: 'offhand', armor: 'armor', ui: 'ui', 0: 'inventory', 119: 'offhand', 120: 'armor', 124: 'ui'
}

/** The part of the inventory that a window's slots are; undefined for a window that is not open. */
export const areaOf = (window: WindowId | undefined, state: ClientState): WindowArea | undefined =>
  window === undefined ? undefined : AREAS[window] ?? (window === state.screen.window?.id ? 'open' : undefined)
