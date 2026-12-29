import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Item } from '../protocol/items.ts'
import { MissingItemsError, planCraft, recipesFor, type CraftPlan } from './craft-plan.ts'
import type { Recipe } from './recipes.ts'
import { globalsOf, recipe, stateOf } from '../../test/support/fake.ts'

const tag = (name: string, count = 1) => ({ type: 'tag', tag: `minecraft:${name}`, count }) as const, NONE = { type: 'empty', count: 0 } as const
const table = (id: number, ingredients: Parameters<typeof recipe>[2], name: string, count = 1, more: Partial<Recipe> = {}) => recipe(id, 'crafting_table', ingredients, [{ name, count }], more)
const RECIPES = [
  table(1, ['oak_log'], 'oak_planks', 4), table(2, ['birch_log'], 'birch_planks', 4), table(3, [tag('planks'), tag('planks')], 'stick', 4, { kind: 'shaped', width: 1, height: 2 }),
  table(4, ['iron_ingot', 'iron_ingot', 'iron_ingot', NONE, 'stick', NONE, NONE, 'stick', NONE], 'iron_pickaxe', 1, { kind: 'shaped', width: 3, height: 3 }),
  table(5, ['iron_block'], 'iron_ingot', 9), table(6, Array(9).fill('iron_ingot'), 'iron_block', 1, { kind: 'shaped', width: 3, height: 3 }), table(7, ['iron_ingot'], 'iron_nugget', 9), table(8, Array(9).fill('iron_nugget'), 'iron_ingot'),
  table(9, Array(8).fill(tag('planks')), 'chest'), table(10, ['paper', 'paper', 'paper', 'leather'], 'book'), table(11, ['sugar_cane', 'sugar_cane', 'sugar_cane'], 'paper', 3),
  recipe(12, 'stonecutter', ['stone'], [{ name: 'stick', count: 9 }])
]
const some = (has: Record<string, number>): Item[] => Object.entries(has).map(([name, count]) => ({ name, count, metadata: 0, stackId: 0 }))
const plan = (what: Parameters<typeof planCraft>[2], count: number, has: Record<string, number>, recipes = RECIPES) => planCraft({ ...globalsOf('1.21.42', ['oak_planks', 'birch_planks']), recipes }, some(has), what, count)!
const steps = (made: CraftPlan) => made.steps.map(({ recipe: { name }, times }) => `${times} ${name}`)
const missing = (made: CraftPlan) => made.missing.map(({ name, count }) => `${count} ${name}`)

test('recipesFor: of one station, the client\'s choice first', () => {
  const stick = table(1, [], 'stick'), { globals } = stateOf({ recipes: [{ ...stick, priority: 2 }, { ...stick, id: 2, priority: 1 }, { ...stick, id: 3, station: 'other' }, { ...stick, id: 9, results: [] }] })
  assert.deepEqual([recipesFor(globals, 'minecraft:stick').map(r => r.id), recipesFor(globals, /ick$/, 'other').map(r => r.id)], [[2, 1], [3]])
})

test('all that comes before it, in its order', () => {
  const made = plan('iron_pickaxe', 1, { oak_log: 1, iron_block: 1 })
  assert.deepEqual([steps(made), missing(made), made.count, made.needsTable], [['1 iron_ingot', '1 oak_planks', '1 stick', '1 iron_pickaxe'], [], 1, true])
  assert.deepEqual(made.steps.at(-1)?.uses.map(use => use?.name), ['iron_ingot', 'iron_ingot', 'iron_ingot', undefined, 'stick', undefined, undefined, 'stick', undefined])
  assert.deepEqual(steps(plan('minecraft:stick', 1, { birch_log: 1, oak_planks: 2 })), ['1 stick'], 'only what is needed')
})

test('it makes more than what the player has, and says how many', () => {
  const made = plan(/^stick$/, 5, { stick: 60, oak_planks: 9 })
  assert.deepEqual([steps(made), made.count, made.needsTable], [['2 stick'], 8, false])
  assert.deepEqual(steps(plan(RECIPES[4]!, 1, { iron_ingot: 64, iron_block: 1 })), ['1 iron_ingot'], 'ingots are not made of ingots')
})

test('one kind for each ingredient in a step, and all kinds in all', () => {
  const made = plan('stick', 8, { oak_planks: 3, birch_planks: 1 })
  assert.deepEqual(made.steps.map(({ uses, times }) => [times, uses.map(use => use?.name)]), [[1, ['oak_planks', 'oak_planks']], [1, ['oak_planks', 'birch_planks']]])
  assert.deepEqual(steps(plan('chest', 1, { oak_log: 1, birch_log: 1 })), ['1 oak_planks', '1 birch_planks', '1 chest'])
})

test('what is the same is done together, up to a stack', () => {
  assert.deepEqual(steps(plan('chest', 16, { oak_log: 32 })), ['16 oak_planks', '8 chest', '16 oak_planks', '8 chest'])
})

test('missing: the item itself, or the part of it that the player has not begun', () => {
  assert.deepEqual(missing(plan('iron_pickaxe', 1, {})), ['3 iron_ingot', '2 stick'])
  assert.deepEqual(missing(plan('iron_pickaxe', 1, { iron_nugget: 8, stick: 1 })), ['3 iron_ingot', '1 stick'], 'not one nugget')
  assert.deepEqual(missing(plan('book', 2, { leather: 1, sugar_cane: 5 })), ['1 sugar_cane', '1 leather'])
  const made = plan('chest', 3, { oak_log: 2 })
  assert.deepEqual([missing(made), steps(made), made.missing[0]?.items.filter(name => /^(oak|birch)_/.test(name)), made.count], [['16 planks'], ['2 oak_planks', '1 chest', '2 chest'], ['oak_planks', 'birch_planks'], 3])
  assert.equal(plan('cake', 1, {}), undefined)
  assert.equal(new MissingItemsError('3 chest', made.missing).message, 'Missing for 3 chest: 16 planks')
})

test('missing: of several ways, the one that there is most of', () => {
  const ways = [table(1, ['iron_ingot', 'stick'], 'shears'), table(2, ['iron_ingot', 'paper', 'leather'], 'shears'), table(3, ['shears', 'book'], 'chest'), table(4, ['iron_ingot', 'stick', 'stick', 'stick'], 'shears')]
  assert.deepEqual([missing(plan('shears', 1, { paper: 1, leather: 1, stick: 1 }, ways)), missing(plan('chest', 1, { paper: 1, leather: 1, stick: 1, book: 1 }, ways))], [['1 iron_ingot'], ['1 iron_ingot']])
  assert.deepEqual(plan('chest', 1, { paper: 1, leather: 1, book: 1 }, ways).steps.map(({ recipe: { id } }) => id), [2, 3])
})

test('old items that differ in the variant only', () => {
  const kinds: Item[] = [0, 2].map(variant => ({ name: 'oak_planks', metadata: 0, variant, count: 1, stackId: 0 })), one = table(1, [{ type: 'item', name: 'oak_planks', metadata: 2, count: 1 }], 'stick')
  assert.deepEqual(planCraft({ ...globalsOf('1.16.201', ['oak_planks']), recipes: [one] }, kinds, 'stick')?.steps[0]?.uses, [{ name: 'oak_planks', metadata: 0, variant: 2 }])
})

test('missing: what only the game can say', () => {
  assert.deepEqual(plan('stick', 1, {}, [table(1, [{ type: 'molang', expression: 'q.x', version: 1, count: 1 }], 'stick')]).missing, [{ name: 'molang', count: 1, items: ['molang'] }])
})

test('it gives up in good time where all can be made of all', () => {
  const colors = Array.from({ length: 16 }, (_, i) => `c${i}`)
  const recipes = [table(1000, Array(3).fill(tag('wool')), 'bed'), ...colors.flatMap((to, i) => colors.filter(from => from !== to).map((from, j) => table(i * 16 + j, [`${from}_wool`, `${to}_dye`], `${to}_wool`)))]
  const made = plan('bed', 1, { c0_wool: 1, ...Object.fromEntries(colors.map(color => [`${color}_dye`, 9])) }, recipes)
  assert.deepEqual([missing(made), steps(made)], [['2 wool'], ['1 bed']])
  const other = plan('c9_wool', 2, { c0_wool: 1, ...Object.fromEntries(colors.map(color => [`${color}_dye`, 9])) }, recipes)
  assert.deepEqual([other.count, other.missing.length], [2, 1])
})
