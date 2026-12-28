import assert from 'node:assert/strict'
import { test } from 'node:test'
import { packet } from '../../../test/support/fake-connection.ts'
import { stateOf } from '../../../test/support/fake.ts'
import { unlockedRecipes } from './unlocked_recipes.ts'

test('keeps the names of the unlocked recipes', () => {
  const state = stateOf()
  const after = (unlock_type: string, ...recipes: string[]) => {
    unlockedRecipes(state, packet('unlocked_recipes', { unlock_type, recipes }))
    return state.globals.unlocked && [...state.globals.unlocked]
  }
  assert.equal(after('empty'), undefined)
  assert.deepEqual(after('initially_unlocked', 'minecraft:torch', 'minecraft:bow'), ['minecraft:torch', 'minecraft:bow'])
  assert.deepEqual(after('newly_unlocked', 'bed_color_0'), ['minecraft:torch', 'minecraft:bow', 'bed_color_0'])
  assert.deepEqual(after('remove_unlocked', 'minecraft:torch'), ['minecraft:bow', 'bed_color_0'])
  assert.deepEqual(after('remove_all_unlocked'), [])
})
