import { BEACON } from '../actions/slots.ts'
import { BeaconEffect, type BeaconPrimaryEffect, type BeaconSecondaryEffect } from '../protocol/enums.ts'
import type { Wait } from '../client/waiter.ts'
import { Screen } from './screen.ts'
import type { Match } from '../state/inventory.ts'

export class BeaconScreen extends Screen {
  readonly slots = BEACON

  /** Pays for the effects: speed (1), haste (3), strength (5), jump boost (8), regeneration (10), resistance (11). */
  pay ({ payment, primary, secondary = BeaconEffect.None, ...limit }: Wait & { payment: Match, primary: BeaconPrimaryEffect, secondary?: BeaconSecondaryEffect }): Promise<void> {
    return this.inTurn(limit, async wait => {
      await this.put(payment, BEACON.payment, 1, wait)
      await this.act('payBeacon', { primary, secondary }, wait)
    })
  }
}
