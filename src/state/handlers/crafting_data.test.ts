import assert from 'node:assert/strict'
import { test } from 'node:test'
import { recipe } from '../../../test/support/fake.ts'
import { after } from '../../../test/support/receive.ts'

test('replaces the recipes', () => {
  const { globals: { recipes } } = after('crafting_data', { recipes: [{ type: 'multi', recipe: { network_id: 6 } }] }, { recipes: [recipe(1, 'crafting_table', [], [])] })
  assert.deepEqual(recipes.map(r => r.id), [6])
})
