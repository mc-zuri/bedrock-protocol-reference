import assert from 'node:assert/strict'
import { test } from 'node:test'
import { ANVIL } from '../actions/slots.ts'
import { own } from '../state/inventory.ts'
import { playing } from '../../test/support/fake.ts'

test('repairs with a material, or renames only', async () => {
  const { client, sent, at } = playing('anvil', [[own(0), { name: 'iron_sword', count: 1 }], [own(1), { name: 'iron_ingot', count: 5 }]])
  const { place: to } = await client.screens.open('anvil').combine({ item: 'iron_sword', material: 'iron_ingot', count: 2, name: 'New' })
  assert.deepEqual([at(to), at(own(1)), at(ANVIL.material)], ['1 iron_sword', '3 iron_ingot', undefined])
  assert.deepEqual(sent().at(-1), ['optional', 'consume', 'consume', 'take'])
  assert.equal(at((await client.screens.open('anvil').combine({ item: 'iron_sword', name: 'Newer' })).place), '1 iron_sword')
  assert.deepEqual(sent().at(-1), ['optional', 'consume', 'take'])
})
