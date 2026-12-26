import assert from 'node:assert/strict'
import { test } from 'node:test'
import { offersOf } from './trading.ts'
import { compound, int, root, string, type Tagged } from '../protocol/nbt.ts'
import { stateOf } from '../../test/support/fake.ts'
import { make } from '../../test/support/make.ts'

test('offers that cannot be read are left out, and prices and counts that are not said', () => {
  const stick = compound({ Name: string('minecraft:stick') }), sell = compound({ Name: string('diamond'), Count: int(2), Damage: int(1), tag: compound({ a: int(1) }) })
  const offers: Tagged[] = [{ sell }, { netId: int(1) }, { netId: int(2), sell: compound({}) }, { netId: int(3), sell, buyA: stick, buyCountA: int(0) }]
  assert.deepEqual(offersOf(stateOf({ offers })), [{ recipe: 3, sell: { name: 'diamond', count: 2, metadata: 1, nbt: root({ a: int(1) }) }, buy: [{ name: 'stick', count: 1, place: { container: 'trade2_ingredient1', slot: 4 } }] }])
  assert.throws(() => make('buy', { offer: 1 }, [], { offers }), /has 1 offers, not 2/)
})
