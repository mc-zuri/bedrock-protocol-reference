import assert from 'node:assert/strict'
import { test } from 'node:test'
import { GRINDSTONE } from './slots.ts'
import type { ItemLike } from '../protocol/items.ts'
import { compounds, int, numberIn, root, short } from '../protocol/nbt.ts'
import type { Place } from '../state/inventory.ts'
import { enchantments, make, sword } from '../../test/support/make.ts'

const ench = (...ids: number[]) => compounds(ids.map(id => ({ id: short(id), lvl: short(1) })))

test('curses stay, a book is a book again, and two items are repaired', () => {
  const grind = (first: ItemLike, second?: ItemLike, version?: string) => make('grind', {}, [[GRINDSTONE.input, first], ...second ? [[GRINDSTONE.additional, second] as [Place, ItemLike]] : []], { ...(version && { version }) })
  assert.deepEqual(enchantments(grind(sword({ ench: ench(9, 27) }), sword({ ench: ench(28, 12) })).tags), [27, 28])
  assert.deepEqual(enchantments(grind(sword({ ench: compounds([{ lvl: short(1) }]) })).tags), []) // an enchantment without an id
  assert.equal(grind({ name: 'enchanted_book', count: 1, nbt: root({ ench: ench(9) }) }).result?.name, 'book')
  const damage = (a: number, b: number) => numberIn(grind(sword({ Damage: int(a) }), sword({ Damage: int(b) })).tags['Damage'])
  assert.deepEqual([damage(200, 200), damage(10, 10)], [138, 0])
  assert.deepEqual([grind(sword()).tags['RepairCost'], grind(sword(), undefined, '1.17.0').tags['RepairCost']], [int(0), undefined])
  assert.deepEqual([grind(sword()).types[0], grind(sword(), undefined, '1.17.0').types[0]], ['craft_grindstone_request', 'non_implemented'])
})

test('the draft has what it makes, before it is asked for', () => {
  assert.deepEqual(make('grind', {}, [[GRINDSTONE.input, sword({ ench: ench(9) })]]).draft.made.map(({ name }) => name), [sword().name])
})

test('the craft is named by the last request that has put an item in, or by the stack', () => {
  const name = (first: Partial<ItemLike>, second?: Partial<ItemLike>, version = '1.21.42') => {
    const action = make('grind', {}, [[GRINDSTONE.input, { ...sword(), ...first }], ...second ? [[GRINDSTONE.additional, { ...sword(), ...second }] as [Place, ItemLike]] : []], { version }).draft.actions[0]
    return action?.type === 'craft_grindstone_request' && action.recipe
  }
  assert.deepEqual([name({ stackId: 30 }), name({ stackId: 30, request: -5 }), name({ stackId: -5 })], [30, -5, -5])
  assert.deepEqual([name({ stackId: 30, request: -5 }, { stackId: 31, request: -7 }), name({ stackId: 30, request: -9 }, { stackId: 31, request: -7 })], [30, -9])
  assert.equal(name({ stackId: 30 }, { stackId: 31 }, '1.19.80'), 31) // the second one's before 1.20.0
})
