import assert from 'node:assert/strict'
import { test } from 'node:test'
import { cellAt } from '../actions/slots.ts'
import type { WindowType } from '../protocol/packets.ts'
import { best, cellsFor, recipeInGrid } from './grid.ts'
import { InventoryState, slotKey } from './inventory.ts'
import type { Recipe } from './recipes.ts'
import { recipe, stateOf } from '../../test/support/fake.ts'

const EMPTY = { type: 'empty', count: 0 } as const
const made = [{ name: 'stick', count: 1 }]
const grid = (window: WindowType | undefined, cells: Record<number, string>, recipes: Recipe[] = []) => stateOf({
  recipes, ...(window && { window: { id: 1, type: window, data: {}, filled: true } }),
  inventory: new InventoryState(Object.entries(cells).map(([slot, name], i) => [slotKey(cellAt(Number(slot))), { name, count: 1, metadata: 0, stackId: i + 1 }]))
})
const shaped = (id: number, width: number, height: number, ingredients: Parameters<typeof recipe>[2], more: Partial<Recipe> = {}) => recipe(id, 'crafting_table', ingredients, made, { width, height, ...more })

test('cellsFor: where the ingredients go, or nothing when the grid is too small', () => {
  const slots = (window: WindowType | undefined, of: Recipe) => cellsFor(grid(window, {}), of)?.map(({ cell }) => cell.slot)
  const l = shaped(1, 2, 2, ['planks', EMPTY, 'planks', 'stick']), long = recipe(2, 'crafting_table', ['stick', 'stick', 'stick', 'stick', 'stick'], made)
  assert.deepEqual([slots(undefined, l), slots('workbench', l), slots('workbench', long)], [[28, 30, 31], [32, 35, 36], [32, 33, 34, 35, 36]])
  assert.deepEqual([slots(undefined, long), slots(undefined, shaped(3, 3, 1, ['stick', 'stick', 'stick'])), slots(undefined, shaped(4, 1, 3, ['stick', 'stick', 'stick']))], [undefined, undefined, undefined])
})

test('recipeInGrid: a shape anywhere in the grid, also mirrored; without a shape in any order', () => {
  const step = shaped(1, 2, 2, ['planks', EMPTY, 'planks', 'planks']), mix = recipe(2, 'crafting_table', ['stick', 'diamond'], made)
  const found = (cells: Record<number, string>) => recipeInGrid(grid('workbench', cells, [step, mix]))?.id
  assert.deepEqual([found({ 36: 'planks', 39: 'planks', 40: 'planks' }), found({ 33: 'planks', 35: 'planks', 36: 'planks' })], [1, 1])
  assert.deepEqual([found({ 32: 'diamond', 40: 'stick' }), found({ 32: 'diamond', 33: 'diamond' }), found({ 32: 'diamond' }), found({})], [2, undefined, undefined, undefined])
  assert.equal(found({ 32: 'planks', 33: 'planks', 35: 'planks', 36: 'planks' }), undefined)
})

test('best: the lowest priority number, and the last of equals', () => {
  const of = (id: number, priority: number) => recipe(id, 'crafting_table', [], made, { priority })
  assert.deepEqual([best([of(1, 2), of(2, 1), of(3, 1), of(4, 3)])?.id, best([])], [3, undefined])
})
