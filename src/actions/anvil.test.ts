import assert from 'node:assert/strict'
import { test } from 'node:test'
import { materialsUsed } from './anvil.ts'
import { ANVIL } from './slots.ts'
import type { ItemLike } from '../protocol/items.ts'
import { compound, int, numberIn, string } from '../protocol/nbt.ts'
import { own, type Place } from '../state/inventory.ts'
import { make, sword } from '../../test/support/make.ts'

test('before 1.19.50 the request always has the name: a new one, its own or the usual', () => {
  const named = sword({ display: compound({ Name: string('Mine') }) })
  const names = (version: string, item: ItemLike, name?: string) => { const { draft } = make('combineInAnvil', { name }, [[ANVIL.input, item]], { version }); return [draft.names, draft.cause] }
  assert.deepEqual([names('1.19.40', named, 'New'), names('1.19.40', named), names('1.19.40', sword())], [[['New'], 'anvil_text'], [['Mine'], 'anvil_text'], [['Iron Sword'], 'anvil_text']])
  assert.deepEqual([names('1.21.42', named, 'New'), names('1.21.42', named)], [[['New'], 'anvil_text'], [[], undefined]])
})

test('the client expects a quarter of the durability for an ingot, and 12% more than a second item has', () => {
  const worn = (damage: number, cost = 0) => sword({ Damage: int(damage), RepairCost: int(cost) })
  const result = (input: ItemLike, material: ItemLike | undefined, count: number) => {
    const { tags } = make('combineInAnvil', { count }, [[ANVIL.input, input], ...(material ? [[ANVIL.material, material] as [Place, ItemLike]] : [])])
    return [numberIn(tags['Damage']), numberIn(tags['RepairCost'])]
  }
  // an iron sword breaks after 250
  assert.deepEqual([result(worn(200), { name: 'diamond', count: 5 }, 2), result(worn(200, 1), worn(200, 3), 1), result(worn(20), worn(0), 1)], [[76, 1], [120, 7], [0, 1]])
  assert.deepEqual([result(worn(200, 1), { name: 'enchanted_book', count: 1 }, 1), result(worn(200, 1), undefined, 0)], [[200, 3], [200, 1]])
  assert.deepEqual(result({ name: 'stick', count: 1 }, { name: 'enchanted_book', count: 1 }, 1), [undefined, 1])
})

test('materialsUsed: as many as it takes to repair the item', () => {
  const used = (input: ItemLike, material?: ItemLike) => materialsUsed(make('sendHome', { from: own(0) }, [[ANVIL.input, input], ...(material ? [[ANVIL.material, material] as [Place, ItemLike]] : [])]).draft)
  const worn = sword({ Damage: int(200) }), diamonds = (count: number) => ({ name: 'diamond', count })
  assert.deepEqual([used(worn), used(worn, diamonds(1)), used(worn, diamonds(9)), used(sword(), diamonds(9))], [0, 1, 4, 1])
  assert.deepEqual([used(worn, sword()), used(worn, { name: 'enchanted_book', count: 1 }), used({ name: 'stick', count: 1 }, diamonds(9))], [1, 1, 1])
})
