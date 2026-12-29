import assert from 'node:assert/strict'
import { test } from 'node:test'
import { int, root } from '../protocol/nbt.ts'
import { own } from '../state/inventory.ts'
import { playing } from '../../test/support/fake.ts'

test('one item, or two', async () => {
  const damaged = (Damage: number) => ({ name: 'iron_sword', count: 1, nbt: root({ Damage: int(Damage) }) })
  const { client, at, sent } = playing('grindstone', [[own(0), damaged(200)], [own(1), damaged(200)]])
  const { place: to } = await client.screens.open('grindstone').grind({ item: 'iron_sword', additional: 'iron_sword' })
  assert.deepEqual([at(to), sent().at(-1)], ['1 iron_sword', ['craft_grindstone_request', 'results_deprecated', 'consume', 'consume', 'take']])
  await client.screens.open('grindstone').grind({ item: 'iron_sword' })
  assert.deepEqual(sent().at(-1), ['craft_grindstone_request', 'results_deprecated', 'consume', 'take'])
})
