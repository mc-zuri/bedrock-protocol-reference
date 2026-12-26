import type { Build } from './action.ts'
import { BEACON } from './slots.ts'

/** Pays with what is in the beacon. */
export const payBeacon: Build<{ primary: number, secondary?: number }> = (draft, { primary, secondary = 0 }) => {
  draft.actions.push({ type: 'beacon_payment', primary, secondary })
  draft.destroy(BEACON.payment, 1)
}
