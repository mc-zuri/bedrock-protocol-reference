import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Button } from './click.ts'
import type { PlayerSlot } from '../protocol/enums.ts'
import type { ItemLike } from '../protocol/items.ts'
import { CURSOR, own, type Place } from '../state/inventory.ts'
import { make } from '../../test/support/make.ts'

const sticks = (count: number): ItemLike => ({ name: 'stick', count })

function click (held: number, there: ItemLike | undefined, button?: Button, at: Place = own(0)) {
  const items: Array<[Place, ItemLike]> = [...(held ? [[CURSOR, sticks(held)] as [Place, ItemLike]] : []), ...(there ? [[at, there] as [Place, ItemLike]] : [])]
  const { draft, types } = make('clickSlot', { at, ...(button && { button }) }, items)
  return [types.join(), draft.at(CURSOR)?.count, draft.at(at)?.count]
}

test('an empty cursor takes all, or the bigger half', () => {
  assert.deepEqual([click(0, sticks(5)), click(0, sticks(5), 'right'), click(0, undefined)], [['take', 5, undefined], ['take', 3, 2], ['', undefined, undefined]])
})

test('a stack on the cursor goes down as far as there is room, one by one with the right button, or changes places', () => {
  assert.deepEqual([click(5, undefined), click(5, sticks(62)), click(5, sticks(1), 'right'), click(5, sticks(64))],
    [['place', undefined, 5], ['place', 3, 64], ['place', 4, 2], ['swap', 64, 5]])
  assert.deepEqual(click(5, { name: 'diamond', count: 2 }), ['swap', 2, 5])
  assert.deepEqual(click(5, undefined, 'left', { container: 'enchanting_input', slot: 14 }), ['place', 4, 1])
})

test('sendHome fills the player\'s slots and leaves the rest where it is', () => {
  const from: Place = { container: 'container', slot: 0 }
  const full = Array.from({ length: 36 }, (_, slot): [Place, ItemLike] => [own(slot as PlayerSlot), slot === 3 ? sticks(60) : { name: 'diamond', count: 64 }])
  const { draft, types } = make('sendHome', { from }, [[from, sticks(10)], ...full])
  assert.deepEqual([types, draft.at(from)?.count, draft.at(own(3))?.count], [['place'], 6, 64])
})

test('an output only gives, and armor and the offhand take what belongs there', () => {
  const output: Place = { container: 'furnace_output', slot: 2 }
  assert.deepEqual([click(5, sticks(4), 'left', output), click(5, sticks(4), 'right', output), click(62, sticks(4), 'left', output), click(5, undefined, 'left', output), click(64, sticks(4), 'left', output)],
    [['take', 9, undefined], ['take', 7, 2], ['take', 64, 2], ['', 5, undefined], ['', 64, 4]])
  assert.deepEqual([click(5, undefined, 'left', { container: 'armor', slot: 0 }), click(5, undefined, 'left', { container: 'offhand', slot: 1 }), click(5, undefined, 'left', { container: 'armor', slot: 4 }), click(5, sticks(5))], [['', 5, undefined], ['', 5, undefined], ['place', 4, 1], ['place', undefined, 10]])
})

test('a smithing table takes into each slot what belongs there', () => {
  const taken = (container: 'smithing_table_template' | 'smithing_table_input' | 'smithing_table_material', slot: number) =>
    ['coast_armor_trim_smithing_template', 'chainmail_boots', 'diamond_sword', 'amethyst_shard', 'netherite_ingot'].filter(name => make('clickSlot', { at: { container, slot } }, [[CURSOR, { name, count: 1 }]]).types.length)
  assert.deepEqual([taken('smithing_table_template', 53), taken('smithing_table_input', 51), taken('smithing_table_material', 52)],
    [['coast_armor_trim_smithing_template'], ['chainmail_boots', 'diamond_sword'], ['amethyst_shard', 'netherite_ingot']])
})

test('sendTo takes the slot with the same item before an empty one', () => {
  const from: Place = own(0), chest = (slot: number): Place => ({ container: 'container', slot }), to = [chest(0), chest(1), chest(2)]
  const { draft } = make('sendTo', { from, to }, [[from, sticks(10)], [chest(0), sticks(64)], [chest(2), sticks(60)]])
  assert.deepEqual([draft.at(from)?.count, draft.at(chest(1)), draft.at(chest(2))?.count], [6, undefined, 64])
  assert.deepEqual([make('sendTo', { from, to }, []).types, make('sendTo', { from, to: [chest(0)] }, [[from, sticks(1)], [chest(0), sticks(64)]]).types], [[], []])
})

test('a number key moves, fills up or swaps', () => {
  const at = own(9), hotbar = own(0), helmet: Place = { container: 'armor', slot: 0 }, sword = { name: 'iron_sword', count: 1 }
  const key = (items: Array<[Place, ItemLike]>, over = at) => { const { draft, types } = make('useNumberKey', { at: over, hotbar }, items); return [types.join(), draft.at(over)?.count, draft.at(hotbar)?.count] }
  assert.deepEqual(key([[at, sticks(5)]]), ['place', undefined, 5])
  assert.deepEqual(key([[hotbar, sticks(5)]]), ['place', 5, undefined])
  assert.deepEqual(key([[at, sticks(5)], [hotbar, sticks(62)]]), ['place', 3, 64])
  assert.deepEqual(key([[at, sticks(5)], [hotbar, sticks(64)]]), ['', 5, 64])
  assert.deepEqual(key([[at, sticks(5)], [hotbar, sword]]), ['swap', 1, 5])
  assert.deepEqual(key([[CURSOR, sticks(5)], [at, sword]]), ['place', 1, 5])
  assert.deepEqual(key([[CURSOR, sticks(5)], [hotbar, sword]]), ['', undefined, 1])
  assert.deepEqual(key([[hotbar, sticks(5)]], helmet), ['', undefined, 5])
  assert.deepEqual([key([[hotbar, sticks(5)]], hotbar), key([])], [['', 5, 5], ['', undefined, undefined]])
  const enchants: Place = { container: 'enchanting_input', slot: 14 }
  assert.deepEqual(key([[hotbar, sticks(5)], [enchants, sword]], enchants), ['', 1, 5])
})
