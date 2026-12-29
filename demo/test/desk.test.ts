import assert from 'node:assert/strict'
import { test } from 'node:test'
import { cellAt, ENCHANTING, FURNACE, furnaceInput, STONECUTTER } from '../../src/actions/slots.ts'
import { own } from '../../src/index.ts'
import { FurnaceProperty } from '../../src/protocol/enums.ts'
import type { WindowType } from '../../src/protocol/packets.ts'
import { playing, recipe } from '../../test/support/fake.ts'
import { Desk } from '../server/desk.ts'

/** A window with items, and the number of a slot by its group and its place in that. */
function desk (window: WindowType | undefined, items: Parameters<typeof playing>[1] = [], more: Parameters<typeof playing>[2] = {}) {
  const game = playing(window, items, more), shown = new Desk(game.client, () => [])
  const id = (label: string, slot = 0) => shown.view()!.groups.find(group => group.label === label)!.slots[slot]!.id
  return { ...game, desk: shown, id }
}
const sticks = (count: number) => ({ name: 'stick', count })

test('nothing is open, or a screen with its slots and those of the player', () => {
  assert.equal(desk(undefined).desk.view(), null)
  const { desk: chest } = desk('container', [[{ container: 'container', slot: 3 }, sticks(2)], [own(10), sticks(5)]]), view = chest.view()!
  assert.deepEqual(view.groups.map(({ label, slots }) => [label, slots.length]), [['Contents', 27], ['Inventory', 27], ['Hotbar', 9]])
  assert.deepEqual([view.groups[0]!.slots[3]!.item?.count, view.groups[1]!.slots[1]!.item?.count, view.result], [2, 5, undefined])
  for (const type of ['inventory', 'workbench', 'anvil', 'beacon', 'brewing_stand', 'cartography', 'enchantment', 'grindstone', 'loom', 'smithing_table', 'stonecutter', 'trading', 'furnace'] as const) {
    assert.ok(desk(type).desk.view()!.groups.length > 2, type)
  }
})

test('the mouse and the keys move what is in the slots', () => {
  const { desk: chest, id, at } = desk('container', [[own(0), sticks(5)]])
  chest.click(id('Hotbar'), 'right')
  assert.equal(chest.view()!.cursor?.count, 3)
  chest.click(id('Contents', 4), 'left')
  assert.equal(at({ container: 'container', slot: 4 }), '3 stick')
  chest.click(id('Hotbar'), 'shift')
  assert.equal(at({ container: 'container', slot: 4 }), '5 stick')
  chest.click(id('Contents', 4), 7)
  assert.equal(at(own(7)), '5 stick')
  // no slot, and no key of the hotbar
  chest.click(999, 'left')
  chest.click(id('Hotbar', 7), 12)
  assert.equal(at(own(7)), '5 stick')
})

test('a click for a screen that is gone does nothing', () => {
  const { desk: chest, id, at, client: { state: { screen } } } = desk('container', [[own(0), sticks(5)]]), slot = id('Hotbar')
  screen.window = { ...screen.window!, type: 'anvil' }
  chest.click(slot, 'left')
  assert.equal(at(own(0)), '5 stick')
})

test('it shows what the grid and the stonecutter make', () => {
  const planks = recipe(1, 'crafting_table', ['stick'], [{ name: 'planks', count: 4 }], { width: 1, height: 1 })
  const { desk: table } = desk('workbench', [[cellAt(32), sticks(1)]], { recipes: [planks] })
  assert.deepEqual([table.view()!.result?.ready, table.view()!.result?.item?.name], [true, 'planks'])
  const { desk: cutter } = desk('stonecutter', [[STONECUTTER.input, sticks(1)]], { recipes: [recipe(2, 'stonecutter', ['stick'], [{ name: 'diamond', count: 2 }])] })
  assert.deepEqual([cutter.view()!.result?.ready, cutter.view()!.choices.map(({ label }) => label)], [false, ['2 Diamond']])
  cutter.choose(0)
  assert.deepEqual([cutter.view()!.result?.ready, cutter.view()!.choices[0]?.chosen], [true, true])
})

test('a furnace shows its fire, and an enchanting table its offers', () => {
  const { desk: furnace, client: { state: { screen } } } = desk('furnace', [[furnaceInput('furnace'), sticks(1)], [FURNACE.fuel, sticks(2)]])
  Object.assign(screen.window!.data, { [FurnaceProperty.LitTime]: 50, [FurnaceProperty.LitDuration]: 100, [FurnaceProperty.TickCount]: 20 })
  assert.deepEqual(furnace.view()!.progress, [{ label: 'Fire', value: 0.5 }, { label: 'Done', value: 0.1 }])
  const { desk: table, client } = desk('enchantment', [[ENCHANTING.input, sticks(1)]])
  client.state.screen.enchantOptions = [{ cost: 7 }] as typeof client.state.screen.enchantOptions
  assert.match(table.view()!.choices[0]!.label, /level 7/)
})
