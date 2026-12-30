import assert from 'node:assert/strict'
import { test } from 'node:test'
import { ANVIL, cellAt, ENCHANTING, FURNACE, furnaceInput, GRINDSTONE, STONECUTTER } from '../../src/actions/slots.ts'
import { own } from '../../src/index.ts'
import { FurnaceProperty } from '../../src/protocol/enums.ts'
import { compound, compounds, int, root, short, string } from '../../src/protocol/nbt.ts'
import type { WindowType } from '../../src/protocol/packets.ts'
import { blockKey } from '../../src/state/world.ts'
import { entityOf, playing, recipe } from '../../test/support/fake.ts'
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
  client.state.screen.enchantOptions = [{ cost: 7, held_enchants: [{ id: 9, level: 3 }], self_enchants: [{ id: 26, level: 1 }], equip_enchants: [] }] as unknown as typeof client.state.screen.enchantOptions
  const [offer] = table.view()!.choices
  assert.match(offer!.label, /level 7/)
  assert.deepEqual([offer!.details, offer!.off], [['Sharpness III', 'Mending'], true])
})

test('a crafter shows its shut cells, and what it makes with the next pulse', () => {
  const { desk: crafter, id, state, connection } = desk('crafter', [[{ container: 'container', slot: 0 }, { name: 'log', count: 1 }]], { recipes: [recipe(4, 'crafting_table', ['log'], [{ name: 'planks', count: 4 }])] }), at = { x: 1, y: 100, z: 2 }
  state.screen.window!.position = at
  state.world.blockEntities.set(blockKey(at), root({ disabled_slots: short(0b10) }))
  const { groups: [grid], result } = crafter.view()!
  assert.deepEqual([grid!.columns, grid!.slots.map(({ shut = false }) => shut).indexOf(true), result?.item?.name, result?.ready], [3, 1, 'planks', false])
  crafter.click(id('Grid', 4), 'left')
  assert.equal(connection.names().at(-1), 'toggle_crafter_slot_request')
})

test('a horse shows what it wears, and its chest', () => {
  const { desk: donkey, state } = desk('horse', [[{ container: 'horse_equip', slot: 0 }, { name: 'saddle', count: 1 }], [{ container: 'container', slot: 1 }, sticks(3)]])
  state.screen.window!.equips = ['saddle']
  state.inventory.size = 16
  assert.deepEqual(donkey.view()!.groups.slice(0, -2).map(({ label, columns, slots }) => [label, columns, slots.length, slots[0]!.item?.name]), [['Saddle', 1, 1, 'saddle'], ['Chest', 5, 15, 'stick']])
  state.screen.window!.equips = ['saddle', 'armor']
  state.inventory.size = 2
  assert.deepEqual(donkey.view()!.groups.slice(0, -2).map(({ label }) => label), ['Saddle', 'Armor'])
})

test('a lectern shows two pages of its book', () => {
  const { desk: lectern, state, connection } = desk('lectern'), at = { x: 1, y: 100, z: 2 }
  state.screen.window!.position = at
  assert.equal(lectern.view()!.book, undefined)
  const pages = compounds(['one', 'two', 'three'].map(text => ({ text: string(text) })))
  state.world.blockEntities.set(blockKey(at), root({ page: int(1), totalPages: int(3), book: compound({ tag: compound({ pages, author: string('A') }) }) }))
  assert.deepEqual(lectern.view()!.book, { title: 'Book', author: 'A', pages: ['one', 'two', 'three'], page: 3 })
  const turns = () => connection.sent.flatMap(p => p.name === 'lectern_update' ? [p.params.page] : [])
  for (const opening of [0, 2, -1]) lectern.choose(opening)
  assert.deepEqual(turns(), [0])
})

test('a container and an animal have their own names', () => {
  const { desk: chest, state } = desk('container'), at = { x: 1, y: 100, z: 2 }, window = state.screen.window!
  assert.equal(chest.view()!.title, 'Container')
  window.position = at
  assert.equal(chest.view()!.title, 'Container')
  window.type = 'hopper'
  assert.equal(chest.view()!.title, 'Hopper')
  state.entities.set(5n, entityOf('donkey', 5n))
  Object.assign(window, { type: 'horse', entityId: 5n })
  assert.equal(chest.view()!.title, 'Donkey')
})

test('the grindstone and the anvil show what they would make', () => {
  const ench = compounds([{ id: short(9), lvl: short(5) }, { id: short(28), lvl: short(1) }])
  const { desk: stone, state } = desk('grindstone', [[GRINDSTONE.input, { name: 'diamond_sword', count: 1, nbt: root({ ench }) }]])
  const view = stone.view()!
  assert.deepEqual(view.groups[0]!.slots[0]!.item?.enchantments, ['Sharpness V', 'Curse of Vanishing'])
  assert.deepEqual([view.result?.ready, view.result?.item?.name, view.result?.item?.enchantments], [true, 'diamond_sword', ['Curse of Vanishing']])
  state.inventory.slots.clear()
  assert.deepEqual([stone.view()!.result?.ready, stone.view()!.result?.item], [false, null])
  const { desk: anvil, state: { screen } } = desk('anvil', [[ANVIL.input, { name: 'diamond_sword', count: 1 }]])
  screen.typed = 'Sting'
  const { result } = anvil.view()!
  assert.deepEqual([result?.item?.label, result?.note], ['Sting', 'Costs 1 level'])
})
