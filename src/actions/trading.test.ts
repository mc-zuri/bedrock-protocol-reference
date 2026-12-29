import assert from 'node:assert/strict'
import { test } from 'node:test'
import { TRADE } from './slots.ts'
import { offersOf, paid } from './trading.ts'
import { compound, int, root, string, type Tagged } from '../protocol/nbt.ts'
import { InventoryState, slotKey } from '../state/inventory.ts'
import { stateOf } from '../../test/support/fake.ts'
import { make } from '../../test/support/make.ts'

test('offers that cannot be read are left out, and prices and counts that are not said', () => {
  const stick = compound({ Name: string('minecraft:stick') }), sell = compound({ Name: string('diamond'), Count: int(2), Damage: int(1), tag: compound({ a: int(1) }) })
  const offers: Tagged[] = [{ sell }, { netId: int(1) }, { netId: int(2), sell: compound({}) }, { netId: int(3), sell, buyA: stick, buyCountA: int(0) }]
  assert.deepEqual(offersOf(stateOf({ offers })), [{ recipe: 3, sell: { name: 'diamond', count: 2, metadata: 1, nbt: root({ a: int(1) }) }, left: Infinity, buy: [{ name: 'stick', count: 1, place: { container: 'trade2_ingredient1', slot: 4 } }] }])
  assert.throws(() => make('buy', { offer: 1 }, [], { offers }), /has 1 offers, not 2/)
})

test('an offer is paid when its slots have enough of what it costs, and paying in takes the first stack', () => {
  const offer = { recipe: 1, sell: { name: 'bread', count: 1 }, left: 1, buy: [{ name: 'stick', count: 2, place: TRADE.first }] }
  const has = (name: string, count: number) => paid(stateOf({ inventory: new InventoryState([[slotKey(TRADE.first), { name, count, metadata: 0, stackId: 1 }]]) }), offer)
  assert.deepEqual([has('stick', 2), has('stick', 1), has('diamond', 9), paid(stateOf(), offer)], [true, false, false, false])
  assert.deepEqual(make('payIn', { name: 'stick', place: TRADE.first }, []).draft.actions, [])
})
