import assert from 'node:assert/strict'
import { test } from 'node:test'
import { BEACON } from './slots.ts'
import { make } from '../../test/support/make.ts'

test('one of what is in the beacon is the payment', () => {
  const { draft, types } = make('payBeacon', { primary: 3, secondary: 10 }, [[BEACON.payment, { name: 'diamond', count: 2 }]])
  assert.deepEqual([types, draft.actions[0], draft.at(BEACON.payment)?.count], [['beacon_payment', 'destroy'], { type: 'beacon_payment', primary: 3, secondary: 10 }, 1])
  assert.throws(() => make('payBeacon', { primary: 1 }, []), /beacon_payment 27/)
})
