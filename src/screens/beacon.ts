import { BEACON } from '../actions/slots.ts'
import { Screen } from './screen.ts'
import type { Match } from '../state/inventory.ts'

export class BeaconScreen extends Screen {
  /** Pays for the effects: 1 speed, 3 haste, 5 strength, 8 jump boost, 10 regeneration, 11 resistance. */
  async pay ({ payment, primary, secondary = 0 }: { payment: Match, primary: number, secondary?: number }): Promise<void> {
    await this.put(payment, BEACON.payment, 1)
    await this.act('payBeacon', { primary, secondary })
  }
}
