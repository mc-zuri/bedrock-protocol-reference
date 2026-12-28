import assert from 'node:assert/strict'
import { test } from 'node:test'
import { globalsOf, recipe } from '../../test/support/fake.ts'
import { bookChoice, isUnlocked } from './recipe-book.ts'
import type { Recipe } from './recipes.ts'

const of = (name: string, id = 0, more: Partial<Recipe> = {}) => recipe(id, 'crafting_table', [], [], { name, ...more })
const numbers = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => i + from)

/** Those that a 1.26.51 server lists for an item, by their names, and of which a player has the ingredients. */
const chosen = (names: string[], can: string[], version = '1.26.51') =>
  bookChoice(globalsOf(version), names.map((name, i) => of(name, i)), ({ name }) => can.includes(name))?.name

test('bookChoice: of two recipes for the same, the one that the 1.26.51 client has taken', () => {
  const bundles = (dye: number) => [`bundle_dye_${dye}`, ...numbers(0, 19).filter(i => i !== dye).map(i => `bundle_dye_${dye}_${i}`).sort()]
  assert.equal(chosen(bundles(1), ['bundle_dye_1_0', 'bundle_dye_1_16']), 'bundle_dye_1_0')
  assert.equal(chosen(bundles(10), ['bundle_dye_10_17', 'bundle_dye_10_3']), 'bundle_dye_10_17')
  const harnesses = ['harness_color_14', ...numbers(0, 19).filter(i => i !== 14).map(i => `harness_color_${i}_14`).sort()]
  assert.equal(chosen(harnesses, ['harness_color_0_14', 'harness_color_16_14']), 'harness_color_16_14')
})

test('bookChoice: the last that the server has sent before 1.26.40', () => {
  assert.equal(chosen(['bundle_dye_1_0', 'bundle_dye_1_16'], ['bundle_dye_1_0', 'bundle_dye_1_16'], '1.26.30'), 'bundle_dye_1_16')
})

test('bookChoice: the lowest priority number first, and only what is unlocked', () => {
  const some = [of('a', 1, { priority: 2 }), of('b', 2, { priority: 1 }), of('c', 3, { fullName: 'minecraft:c' })], globals = globalsOf('1.26.51')
  assert.equal(bookChoice(globals, some, () => true)?.id, 3)
  assert.equal(bookChoice({ ...globals, unlocked: new Set(['a', 'b']) }, some, () => true)?.id, 2)
  assert.equal(bookChoice(globals, some, () => false), undefined)
  assert.equal(bookChoice(globals, [of('a', 1), of('a', 2)], () => true)?.id, 1)
})

test('isUnlocked: all of them without the rule, or when the server does not say', () => {
  const torch = of('torch', 1, { fullName: 'minecraft:torch' }), rules = new Map<string, unknown>()
  assert.equal(isUnlocked({ rules }, torch), true)
  assert.equal(isUnlocked({ rules, unlocked: new Set() }, torch), false)
  assert.equal(isUnlocked({ rules, unlocked: new Set(['minecraft:torch']) }, torch), true)
  assert.equal(isUnlocked({ rules: new Map([['recipesunlock', false]]), unlocked: new Set() }, torch), true)
})
