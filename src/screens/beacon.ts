import { BEACON } from '../actions/slots.ts'
import { BeaconEffect, type BeaconPrimaryEffect, type BeaconSecondaryEffect } from '../protocol/enums.ts'
import type { Item } from '../protocol/items.ts'
import type { Wait } from '../client/waiter.ts'
import { Screen } from './screen.ts'
import type { Match, Stack } from '../state/inventory.ts'

export interface BeaconEffects { primary: BeaconPrimaryEffect, secondary?: BeaconSecondaryEffect | undefined }

export class BeaconScreen extends Screen {
  readonly slots = BEACON

  /** Pays for the effects: speed (1), haste (3), strength (5), jump boost (8), regeneration (10), resistance (11). */
  pay ({ payment, primary, secondary, ...limit }: Wait & BeaconEffects & { payment: Match }): Promise<void> {
    return this.inTurn(limit, async wait => {
      await this.putPayment(payment, wait)
      await this.confirm({ primary, secondary, ...wait })
    })
  }

  // By hand

  get payment (): Item | undefined { return this.at(BEACON.payment) }
  putPayment (match: Match, limit?: Wait): Promise<number> { return this.put(match, BEACON.payment, 1, limit) }
  takePayment (limit?: Wait): Promise<Stack> { return this.take(BEACON.payment, undefined, limit) }
  /** Chooses the effects, for what is in the beacon. */
  async confirm ({ primary, secondary = BeaconEffect.None, ...limit }: Wait & BeaconEffects): Promise<void> { await this.act('payBeacon', { primary, secondary }, limit) }
}
