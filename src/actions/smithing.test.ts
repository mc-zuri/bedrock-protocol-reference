import assert from 'node:assert/strict'
import { test } from 'node:test'
import { SMITHING } from './slots.ts'
import type { ItemLike } from '../protocol/items.ts'
import { compound, int, string } from '../protocol/nbt.ts'
import type { Place } from '../state/inventory.ts'
import { recipe } from '../../test/support/fake.ts'
import { make, sword, type Made } from '../../test/support/make.ts'

const INPUT: [Place, ItemLike] = [SMITHING.input, sword({ Damage: int(9) })], MATERIAL: [Place, ItemLike] = [SMITHING.material, { name: 'diamond', count: 1 }], TEMPLATE: [Place, ItemLike] = [SMITHING.template, { name: 'stick', count: 1 }]
const consumed = ({ draft }: Made) => draft.actions.flatMap(a => a.type === 'consume' ? [a.source.slot] : [])

test('an upgrade keeps the tags; without a template the material is used first until 1.19.80', () => {
  const recipes = [recipe(5, 'smithing_table', ['iron_sword', 'diamond'], [{ name: 'planks', count: 1 }])]
  const old = make('smithItem', {}, [INPUT, MATERIAL], { version: '1.19.40', recipes }), later = make('smithItem', {}, [INPUT, MATERIAL], { version: '1.19.80', recipes })
  assert.deepEqual([old.result?.name, old.tags['Damage'], consumed(old), consumed(later)], ['planks', int(9), [52, 51], [51, 52]])
})

test('before 1.18.11 the client knows the recipe itself', () => {
  const { types, result } = make('smithItem', {}, [[SMITHING.input, { name: 'stick', count: 1 }], MATERIAL], { version: '1.17.0' })
  assert.deepEqual([types[0], result?.name], ['non_implemented', 'stick'])
})

test('a trim is of the material and the template, on the item itself', () => {
  const recipes = [recipe(5, 'smithing_table', ['stick', 'iron_sword', 'diamond'], [], { kind: 'smithing_trim' })]
  const trimmed = make('smithItem', {}, [INPUT, MATERIAL, TEMPLATE], { recipes })
  assert.deepEqual([trimmed.result?.name, trimmed.tags['Trim'], consumed(trimmed)], ['iron_sword', compound({ Material: string('diamond'), Pattern: string('stick') }), [53, 51, 52]])
})
