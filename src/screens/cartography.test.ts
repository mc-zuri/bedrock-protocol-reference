import assert from 'node:assert/strict'
import { test } from 'node:test'
import { own } from '../state/inventory.ts'
import { playing, recipe } from '../../test/support/fake.ts'

test('a map with a compass, and a copy of nothing else', async () => {
  const recipes = [recipe(5, 'cartography_table', ['paper', 'compass'], [{ name: 'empty_map', count: 1, metadata: 2 }]), recipe(6, 'cartography_table', ['paper'], [{ name: 'empty_map', count: 1 }])]
  const { client, state } = playing('cartography', [[own(0), { name: 'paper', count: 2 }], [own(1), { name: 'compass', count: 1 }]], { recipes, more: ['empty_map'] })
  assert.equal(state.inventory.at((await client.screens.open('cartography_table').draw({ item: 'paper', additional: 'compass' })).place)?.metadata, 2)
  assert.equal(state.inventory.at((await client.screens.open('cartography_table').draw({ item: 'paper', name: 'Home' })).place)?.metadata, 0)
})
