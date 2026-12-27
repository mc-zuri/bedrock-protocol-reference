import { BeaconEffect, type BeaconPrimaryEffect, type BeaconSecondaryEffect } from '../protocol/enums.ts'
import type { Build } from './action.ts'
import { BEACON } from './slots.ts'

/** Pays with what is in the beacon. */
export const payBeacon: Build<{ primary: BeaconPrimaryEffect, secondary?: BeaconSecondaryEffect }> = (draft, { primary, secondary = BeaconEffect.None }) => {
  draft.actions.push({ type: 'beacon_payment', primary, secondary })
  draft.destroy(BEACON.payment, 1)
}
