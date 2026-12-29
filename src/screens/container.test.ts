import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { PlayerSlot } from '../protocol/enums.ts'
import { own, type Place } from '../state/inventory.ts'
import { playing } from '../../test/support/fake.ts'

const chest = (slot: number): Place => ({ container: 'container', slot })

test('what is in it, and items in and out', async () => {
  const { client, at } = playing('container', [[own(0), { name: 'stick', count: 40 }], [own(1), { name: 'stick', count: 40 }], [chest(3), { name: 'stick', count: 60 }], [chest(26), { name: 'diamond', count: 2 }]]), screen = client.screen('container')
  assert.deepEqual([screen.items().map(({ place }) => place.slot), screen.items(/^dia/).length], [[3, 26], 1])
  assert.equal(await screen.deposit('stick', 50), 50)
  assert.deepEqual([own(0), own(1), chest(3), chest(0)].map(at), [undefined, '30 stick', '64 stick', '46 stick'])
  assert.equal(await screen.withdraw('stick', 70), 70)
  assert.deepEqual([client.inventory.count('stick'), screen.items('stick').reduce((sum, { item }) => sum + item.count, 0)], [100, 40])
  assert.deepEqual([await screen.withdraw('stick'), await screen.withdraw('stick')], [40, 0])
})

test('with a count it is all of them or none', async () => {
  const full = Array.from({ length: 36 }, (_, slot): [Place, { name: string, count: number }] => [own(slot as PlayerSlot), { name: 'iron_sword', count: 1 }])
  const { client, sent } = playing('container', [...full, [chest(0), { name: 'stick', count: 5 }]]), screen = client.screen('container')
  await assert.rejects(screen.withdraw('stick', 5), { code: 'not_possible', message: 'There is room for 0 stick, not for 5' })
  await assert.rejects(screen.withdraw('stick', 6), { code: 'not_possible', message: 'There are 5 stick, not 6' })
  await assert.rejects(screen.deposit(/apple/, 1), /There are 0 \/apple\/, not 1/)
  assert.equal(await screen.withdraw('stick'), 0)
  assert.deepEqual(sent(), [])
})

test('not for a screen whose slots differ', () => {
  const { client } = playing('horse', [])
  assert.throws(() => client.screen('container').items(), { code: 'not_possible', message: /horse/ })
})
