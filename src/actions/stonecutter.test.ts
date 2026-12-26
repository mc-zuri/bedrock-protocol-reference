import assert from 'node:assert/strict'
import { test } from 'node:test'
import { STONECUTTER } from './slots.ts'
import { recipe } from '../../test/support/fake.ts'
import { make } from '../../test/support/make.ts'

test('before 1.17.40 it does not say which recipe, and from 1.18.30 not what it makes', () => {
  const recipes = [recipe(5, 'stonecutter', ['planks'], [{ name: 'stick', count: 2 }])]
  const cut = (version: string) => { const { types, result, draft } = make('cutStone', { recipe: 5, times: 3 }, [[STONECUTTER.input, { name: 'planks', count: 4 }]], { version, recipes }); return [types[0], types.includes('results_deprecated'), result?.count, draft.at(STONECUTTER.input)?.count] }
  assert.deepEqual([cut('1.17.0'), cut('1.18.0'), cut('1.18.30')], [['non_implemented', true, 6, 1], ['craft_recipe', true, 6, 1], ['craft_recipe', false, 6, 1]])
  assert.equal(make('cutStone', { recipe: 5 }, [[STONECUTTER.input, { name: 'planks', count: 4 }]], { recipes }).result?.count, 2)
})
