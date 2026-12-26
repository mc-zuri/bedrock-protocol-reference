import assert from 'node:assert/strict'
import { test } from 'node:test'
import { ENCHANTING } from './slots.ts'
import type { ItemLike } from '../protocol/items.ts'
import type { Place } from '../state/inventory.ts'
import { enchantments, make } from '../../test/support/make.ts'

test('a book becomes an enchanted one, and no offer is an error', () => {
  const option = { cost: 1, slot_flags: 0, equip_enchants: [], held_enchants: [{ id: 9, level: 2 }], self_enchants: [], name: '', option_id: 7 }
  const items: Array<[Place, ItemLike]> = [[ENCHANTING.input, { name: 'book', count: 1 }], [ENCHANTING.lapis, { name: 'lapis_lazuli', count: 3 }]]
  const { draft } = make('enchantItem', { offer: 0 }, items, { enchantOptions: [option] })
  assert.deepEqual([draft.at(ENCHANTING.input)?.name, enchantments(draft.at(ENCHANTING.input)?.nbt?.value)], ['enchanted_book', [9]])
  assert.throws(() => make('enchantItem', { offer: 1 }, items, { enchantOptions: [option] }), /no offer 1/)
})
