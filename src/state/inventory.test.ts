import assert from 'node:assert/strict'
import { test } from 'node:test'
import { compoundIn, root, string } from '../protocol/nbt.ts'
import { CURSOR, InventoryState, OFFHAND, own, slotKey } from './inventory.ts'

const item = (name: string, count: number) => ({ name, count, metadata: 0, stackId: 5 })
const inventory = () => new InventoryState([['inventory 0', item('stick', 2)], ['inventory 9', item('stick', 30)], ['inventory 10', item('diamond', 1)], ['ui 0', item('stick', 64)]])

test('slotKey: several names of the same slot', () => {
  assert.deepEqual([own(3), own(20), { container: 'hotbar_and_inventory', slot: 3 } as const].map(slotKey), ['inventory 3', 'inventory 20', 'inventory 3'])
  assert.deepEqual([OFFHAND, { container: 'armor', slot: 2 } as const, CURSOR, { container: 'barrel', slot: 7 } as const, { container: 'furnace_fuel', slot: 1 } as const].map(slotKey), ['offhand 0', 'armor 2', 'ui 0', 'open 7', 'open 1'])
})

test('a bundle has slots of its own: they are not the cursor, nor those of another bundle', () => {
  const places = [CURSOR, { container: 'dynamic', slot: 0 }, { container: 'dynamic', slot: 0, dynamicId: 7 }] as const
  assert.deepEqual(places.map(slotKey), ['ui 0', 'bundle 0 0', 'bundle 7 0'])
  const inventory = new InventoryState(places.map(place => [slotKey(place), { name: 'stick', count: 1, metadata: 0, stackId: -1 }]))
  inventory.confirm({ id: -1, status: 0, slots: [{ container: 'dynamic', slot: 0, dynamicId: 7, count: 1, stackId: 9, name: '', durability: 0 }] })
  assert.deepEqual(places.map(place => inventory.at(place)?.stackId), [-1, -1, 9])
})

test('what the player has, by name or by a function; the cursor is not looked at', () => {
  const has = inventory()
  assert.deepEqual([has.count('minecraft:stick'), has.count(i => i.count === 1), has.count('egg'), has.own().length], [32, 1, 0, 3])
  assert.deepEqual([has.find('stick'), has.find('egg')], [own(0), undefined])
  assert.deepEqual([has.require('stick'), has.require('stick', 3)], [own(0), own(9)])
  assert.throws(() => has.require('stick', 31), /no 31 stick in one stack/)
  assert.throws(() => has.require(() => false), /no 1 such item/)
})

test('empty slots', () => {
  assert.deepEqual([inventory().empty().length, inventory().requireEmpty()], [33, own(1)])
  const full = new InventoryState(Array.from({ length: 36 }, (_, i) => [`inventory ${i}`, item('stick', 1)]))
  assert.throws(() => full.requireEmpty(), /The inventory is full/)
})

test('confirm: a name beside what the item says already, and a slot that is empty', () => {
  const has = new InventoryState([['inventory 0', { ...item('stick', 2), nbt: root({ display: { type: 'compound', value: { Lore: string('old') } } as never }) }], ['inventory 1', item('stick', 2)]])
  const slot = { container: 'hotbar', count: 2, stackId: 30, name: '', durability: 0 } as const
  has.confirm({ id: -1, status: 0, slots: [{ ...slot, slot: 0, name: 'New' }, { ...slot, slot: 1, count: 0 }, { ...slot, slot: 5 }] })
  assert.deepEqual(compoundIn(has.at(own(0))?.nbt?.value['display']), { Lore: string('old'), Name: string('New') })
  assert.deepEqual([has.at(own(1)), has.at(own(5))], [undefined, undefined])
})
