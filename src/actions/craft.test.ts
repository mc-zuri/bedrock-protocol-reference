import assert from 'node:assert/strict'
import { test } from 'node:test'
import { cellAt } from './slots.ts'
import type { ItemLike } from '../protocol/items.ts'
import { int, root } from '../protocol/nbt.ts'
import { own, type Place } from '../state/inventory.ts'
import { recipe } from '../../test/support/fake.ts'
import { make } from '../../test/support/make.ts'

test('what is missing, and a recipe that is not known', () => {
  const recipes = [recipe(5, 'crafting_table', ['planks'], [{ name: 'stick', count: 1 }])]
  assert.throws(() => make('craftFromBook', { recipe: 5 }, [], { recipes }), /The ingredients for stick are missing/)
  assert.throws(() => make('craftFromGrid', { recipe: 6 }, [], { recipes }), /no recipe 6/)
})

test('fireworks go into the offhand from 1.18.30, and a recipe can make nothing', () => {
  const recipes = [recipe(5, 'crafting_table', ['planks'], [{ name: 'firework_rocket', count: 3 }]), recipe(6, 'crafting_table', ['planks'], [])]
  const at = (version: string, id: number) => { const { draft } = make('craftFromGrid', { recipe: id }, [[cellAt(28), { name: 'planks', count: 1 }]], { version, recipes }); return draft.at({ container: 'offhand', slot: 1 })?.count }
  assert.deepEqual([at('1.18.30', 5), at('1.18.11', 5), at('1.18.30', 6)], [3, undefined, undefined])
})

test('a decorated pot after the first has empty tags', () => {
  const recipes = [recipe(5, 'crafting_table', ['planks'], [{ name: 'decorated_pot', count: 1 }]), recipe(9, 'crafting_table', [], [], { kind: 'multi' })]
  const items: Array<[Place, ItemLike]> = [[cellAt(28), { name: 'planks', count: 1 }]]
  assert.deepEqual([make('craftFromGrid', { recipe: 5 }, items, { recipes }).result?.nbt, make('craftFromGrid', { recipe: 9, like: 5 }, items, { recipes }).result?.nbt], [undefined, root({})])
})

test('what is crafted onto a stack takes over its tags', () => {
  const recipes = [recipe(5, 'crafting_table', ['planks'], [{ name: 'decorated_pot', count: 1 }]), recipe(9, 'crafting_table', [], [], { kind: 'multi' })]
  const { draft } = make('craftFromGrid', { recipe: 9, like: 5 }, [[cellAt(28), { name: 'planks', count: 1 }], [own(0), { name: 'decorated_pot', count: 1 }]], { recipes })
  assert.deepEqual([draft.at(own(0))?.count, draft.at(own(0))?.nbt], [2, undefined])
})

test('a tool out of the recipe book has its damage on 1.19.0 and 1.19.10, but not in the request', () => {
  const recipes = [recipe(5, 'crafting_table', ['planks'], [{ name: 'iron_sword', count: 1 }])]
  const made = (version: string) => { const { draft, tags } = make('craftFromBook', { recipe: 5, to: own(0) }, [[own(3), { name: 'planks', count: 1 }]], { version, recipes }); return [tags, draft.actions.some(action => action.type === 'results_deprecated' && action.items.some(item => item.nbt))] }
  assert.deepEqual([made('1.18.30'), made('1.19.1'), made('1.19.20')], [[{}, false], [{ Damage: int(0) }, false], [{}, false]])
})
