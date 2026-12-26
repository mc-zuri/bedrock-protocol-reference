import assert from 'node:assert/strict'
import { test } from 'node:test'
import { CARTOGRAPHY } from './slots.ts'
import type { ItemLike } from '../protocol/items.ts'
import type { Place } from '../state/inventory.ts'
import { recipe } from '../../test/support/fake.ts'
import { make } from '../../test/support/make.ts'

test('one item or two; the request always has a name, and the server says what is made', () => {
  const recipes = [recipe(5, 'cartography_table', ['planks'], [{ name: 'stick', count: 1 }]), recipe(6, 'cartography_table', ['planks', 'diamond'], [{ name: 'stick', count: 2 }])]
  const planks: [Place, ItemLike] = [CARTOGRAPHY.input, { name: 'planks', count: 1 }], diamond: [Place, ItemLike] = [CARTOGRAPHY.additional, { name: 'diamond', count: 1 }]
  const one = make('drawMap', {}, [planks], { recipes }), two = make('drawMap', { name: 'Home' }, [planks, diamond], { recipes })
  assert.deepEqual([one.types, one.draft.names, one.draft.cause, one.result?.count], [['optional', 'consume', 'place'], [''], 'cartography_text', 1])
  assert.deepEqual([two.types, two.draft.names, two.result?.count], [['optional', 'consume', 'consume', 'place'], ['Home'], 2])
  assert.throws(() => make('drawMap', {}, [diamond], { recipes }), /no recipe of the cartography_table for diamond/)
})
