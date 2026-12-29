import assert from 'node:assert/strict'
import { test } from 'node:test'
import { compound, int, string } from '../protocol/nbt.ts'
import { own } from '../state/inventory.ts'
import { playing } from '../../test/support/fake.ts'

test('puts both prices in, as often as asked', async () => {
  const stackOf = (name: string, count: number) => compound({ Name: string(`minecraft:${name}`), Count: int(count), Damage: int(0) })
  const { client, state, at } = playing('trading', [[own(0), { name: 'emerald', count: 9 }], [own(1), { name: 'book', count: 2 }]], { more: ['bookshelf'] })
  state.screen.offers = [{ netId: int(7), buyA: stackOf('emerald', 4), buyB: stackOf('book', 1), sell: stackOf('bookshelf', 1) }]
  assert.equal(at((await client.screens.open('trading').buy({ offer: 0, times: 2 })).place), '2 bookshelf')
  assert.deepEqual([at(own(0)), state.inventory.count('book')], ['1 emerald', 0])
  await assert.rejects(client.screens.open('trading').buy({ offer: 1 }), /no offer 1/)
})
