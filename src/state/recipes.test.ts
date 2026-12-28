import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { PacketsIn } from '../protocol/packets.ts'
import { matches, readRecipes, recipeFor, recipeOf, stoneRecipes } from './recipes.ts'
import { ITEMS, globalsOf, recipe, stack, stateOf } from '../../test/support/fake.ts'

const { items } = globalsOf('1.21.42')
const read = (packet: object) => readRecipes(packet as PacketsIn['crafting_data'], items)
const input = (name: keyof typeof ITEMS) => ({ type: 'int_id_meta', network_id: ITEMS[name], metadata: 32767, count: 1 })
const NOTHING = { type: 'invalid', count: 0 }

test('readRecipes: one list with the kind of each, and a furnace\'s are left out', () => {
  const [shaped, multi, ...others] = read({ recipes: [
    { type: 'shaped', recipe: { recipe_id: 'minecraft:stick', network_id: 5, block: 'crafting_table', width: 1, height: 2, input: [[input('planks')], [input('planks')]], output: [stack('stick', 4, 0)], priority: 2 } },
    { type: 'multi', recipe: { network_id: 6 } },
    { type: 'furnace', recipe: { block: 'furnace' } }, { type: 'furnace' }
  ] })
  const planks = { type: 'item', name: 'planks', metadata: undefined, count: 1 }
  assert.deepEqual(shaped, { id: 5, name: 'stick', fullName: 'minecraft:stick', kind: 'shaped', station: 'crafting_table', ingredients: [planks, planks], width: 1, height: 2, results: [{ name: 'stick', count: 4, metadata: 0, stackId: 0 }], priority: 2 })
  assert.deepEqual(multi, { id: 6, name: 'multi', kind: 'multi', station: '', ingredients: [], results: [], priority: 0 })
  assert.deepEqual(others, [])
  assert.equal(read({ recipes: [{ type: 'multi', recipe: { network_id: 7, uuid: 'u' } }] })[0]?.uuid, 'u')
})

test('readRecipes: smithing with a template, an empty one or none', () => {
  const base = input('iron_sword'), addition = input('diamond'), result = stack('stick', 1, 0)
  const smithing = (raw: object) => read({ recipes: [{ type: 'smithing_transform', recipe: { network_id: 5, recipe_id: 'x', result, ...raw } }] })[0]
  assert.deepEqual([{ template: input('stick'), base, addition }, { template: NOTHING, base, addition }, { input: base, addition }].map(raw => smithing(raw)?.ingredients.map(i => 'name' in i && i.name)),
    [['stick', 'iron_sword', 'diamond'], ['iron_sword', 'diamond'], ['iron_sword', 'diamond']])
  assert.deepEqual([smithing({ base, addition })?.station, smithing({ base, addition })?.results.length], ['smithing_table', 1])
})

test('readRecipes: a list for each kind from 1.26.40', () => {
  const some = [{ network_id: 5, recipe_id: 'a', input: [], output: [] }]
  assert.deepEqual(read({ shapeless_recipes: some, multi_recipes: [{ network_id: 6 }], smithing_trim_recipes: [{ network_id: 7, recipe_id: 'b' }] }).map(r => [r.id, r.kind]), [[5, 'shapeless'], [6, 'multi'], [7, 'smithing_trim']])
})

test('recipeOf and recipeFor', () => {
  const sticks = recipe(5, 'stonecutter', ['planks'], [{ name: 'stick', count: 1 }]), unknown = recipe(6, 'cartography_table', ['planks'], [])
  const state = stateOf({ recipes: [sticks, unknown] }), planks = { name: 'planks', count: 1, metadata: 0, stackId: 0 }
  assert.equal(recipeOf(state, 5), sticks)
  assert.throws(() => recipeOf(state, 9), /no recipe 9/)
  assert.equal(recipeFor(state, 'stonecutter', [planks]), sticks)
  assert.equal(recipeFor(state, 'cartography_table', [planks], () => false), unknown) // the server does not say what it makes
  assert.throws(() => recipeFor(state, 'stonecutter', [planks], () => false), /no recipe of the stonecutter for planks/)
  assert.throws(() => recipeFor(state, 'stonecutter', [planks, planks]), /for planks, planks/)
})

test('matches: an item with its metadata or any, by an alias or a tag', () => {
  const is = (name: string, ingredient: Parameters<typeof matches>[1], more: { metadata?: number, variant?: number } = {}) => matches({ name, metadata: 0, ...more }, ingredient)
  const planks = { type: 'item', name: 'planks', count: 1 } as const
  assert.deepEqual([is('planks', planks), is('stick', planks), is('planks', { ...planks, metadata: 4 }), is('planks', { ...planks, metadata: 4 }, { metadata: 4 }), is('planks', { ...planks, metadata: 4 }, { variant: 4 })], [true, false, false, true, true])
  assert.deepEqual([is('stick', { type: 'alias', name: 'stick', count: 1 }), is('stick', { type: 'alias', name: 'log', count: 1 })], [true, false])
  const tag = (tag: string) => ({ type: 'tag', tag, count: 1 }) as const
  assert.deepEqual([is('oak_planks', tag('minecraft:planks')), is('stick', tag('minecraft:planks')), is('stick', tag('mod:unknown'))], [true, false, false])
  assert.deepEqual([is('crimson_stem', tag('minecraft:logs')), is('crimson_stem', tag('minecraft:logs_that_burn')), is('oak_log', tag('minecraft:logs_that_burn'))], [true, false, true])
  assert.deepEqual([is('stick', { type: 'empty', count: 0 }), is('stick', undefined)], [false, false])
})

test('stoneRecipes: those of the stonecutter for an item, in the order of the server', () => {
  const recipes = [recipe(1, 'stonecutter', ['planks'], []), recipe(2, 'crafting_table', ['planks'], []), recipe(3, 'stonecutter', ['stick'], []), recipe(4, 'stonecutter', ['planks'], [])]
  const state = stateOf({ recipes }), planks = { name: 'planks', count: 1, metadata: 0, stackId: 1 }
  assert.deepEqual([stoneRecipes(state, planks).map(({ id }) => id), stoneRecipes(state, undefined)], [[1, 4], []])
})
