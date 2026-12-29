import assert from 'node:assert/strict'
import { test } from 'node:test'
import { compound, int, string } from '../protocol/nbt.ts'
import { own } from '../state/inventory.ts'
import { playing } from '../../test/support/fake.ts'

test('puts both prices in, as often as asked', async () => {
  const stackOf = (name: string, count: number) => compound({ Name: string(`minecraft:${name}`), Count: int(count), Damage: int(0) })
  const { client, state, at } = playing('trading', [[own(0), { name: 'emerald', count: 9 }], [own(1), { name: 'book', count: 2 }]], { more: ['bookshelf'] })
  state.screen.offers = [{ netId: int(7), buyA: stackOf('emerald', 4), buyB: stackOf('book', 1), sell: stackOf('bookshelf', 1) }]
  assert.equal(at((await client.screen('trading').buy({ offer: 0, times: 2 })).place), '2 bookshelf')
  assert.deepEqual([at(own(0)), state.inventory.count('book')], ['1 emerald', 0])
  await assert.rejects(client.screen('trading').buy({ offer: 1 }), /no offer 1/)
})

test('an offer is used up', async () => {
  const price = compound({ Name: string('minecraft:emerald'), Count: int(1), Damage: int(0) }), sell = compound({ Name: string('minecraft:book'), Count: int(1), Damage: int(0) })
  const { client, state } = playing('trading', [[own(0), { name: 'emerald', count: 9 }]], { more: ['book'] }), screen = client.screen('trading')
  state.screen.offers = [{ netId: int(7), buyA: price, sell, maxUses: int(3), uses: int(1) }]
  await screen.buy({ offer: 'book' })
  assert.equal(screen.offers[0]?.left, 1)
  await assert.rejects(screen.buy({ offer: 'book', times: 2 }), { code: 'not_possible', message: 'The villager sells book 1 more times, not 2' })
  await screen.buy({ offer: 'book' })
  await assert.rejects(screen.takeResult({ offer: 'book' }), { code: 'not_possible' })
  assert.equal(state.inventory.count('emerald'), 7)
})
