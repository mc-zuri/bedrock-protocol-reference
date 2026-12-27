import { BEACON } from '../actions/slots.ts'
import { BeaconEffect, type BeaconPrimaryEffect, type BeaconSecondaryEffect } from '../protocol/enums.ts'
import { Screen } from './screen.ts'
import type { Match } from '../state/inventory.ts'

export class BeaconScreen extends Screen {
  /** Pays for the effects: speed (1), haste (3), strength (5), jump boost (8), regeneration (10), resistance (11). */
  async pay ({ payment, primary, secondary = BeaconEffect.None }: { payment: Match, primary: BeaconPrimaryEffect, secondary?: BeaconSecondaryEffect }): Promise<void> {
    await this.put(payment, BEACON.payment, 1)
    await this.act('payBeacon', { primary, secondary })
  }
}
