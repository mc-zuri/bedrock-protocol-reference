// container_open, container_close, container_set_data, update_equipment, update_trade, player_enchant_options
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { offersOf } from '../../src/actions/index.ts'
import { Inventory } from '../../src/inventory.ts'
import { compound, compounds, int, root, string } from '@bedrock-reference/core/nbt'
import type { Window } from '../../src/state.ts'
import { after } from './receive.ts'

const POSITION = { x: 1, y: 2, z: 3 }
const furnace = (): Window => ({ id: 4, type: 'furnace', data: {}, filled: true })
const item = { name: 'stick', count: 1, metadata: 0, stackId: 5 }

test('container_open: a block', () => {
  assert.deepEqual(after('container_open', { window_id: 2, window_type: 'anvil', coordinates: POSITION, runtime_entity_id: -1n }).window,
    { id: 2, type: 'anvil', position: POSITION, data: {}, filled: false })
})

test('container_open: an entity, and the inventory as 1.16.201 numbers it', () => {
  assert.equal(after('container_open', { window_id: 2, window_type: 'minecart_chest', coordinates: POSITION, runtime_entity_id: 9n }).window?.entityId, 9n)
  for (const type of [255, -1]) assert.equal(after('container_open', { window_id: 2, window_type: type, coordinates: POSITION, runtime_entity_id: 1n }).window?.type, 'inventory')
})

test('container_close: forgets what was in the screen, not what the player has', () => {
  const { window, enchantOptions, inventory } = after('container_close', { window_id: 4 }, { window: furnace(), inventory: new Inventory([['open 0', item], ['inventory 0', item]]) })
  assert.equal(window, undefined)
  assert.deepEqual(enchantOptions, [])
  assert.deepEqual([...inventory.slots.keys()], ['inventory 0'])
})

test('container_set_data: of the open screen only', () => {
  assert.deepEqual(after('container_set_data', { window_id: 4, property: 1, value: 30 }, { window: furnace() }).window?.data, { 1: 30 })
  assert.deepEqual(after('container_set_data', { window_id: 5, property: 1, value: 30 }, { window: furnace() }).window?.data, {})
})

test('update_equipment: opens a horse', () => {
  const { window } = after('update_equipment', { window_id: 6, window_type: 'horse', entity_id: 8n })
  assert.deepEqual([window?.id, window?.type, window?.entityId], [6, 'horse', 8n])
})

test('update_trade: opens a villager with its offers', () => {
  const stackOf = (name: string, count: number) => compound({ Name: string(`minecraft:${name}`), Count: int(count), Damage: int(0) })
  const offers = root({ Recipes: compounds([{ netId: int(77), buyA: stackOf('emerald', 1), buyCountA: int(3), sell: stackOf('stick', 2) }]) })
  const state = after('update_trade', { window_id: 6, window_type: 'trading', villager_unique_id: 8n, offers })
  assert.equal(state.window?.type, 'trading')
  assert.deepEqual(offersOf(state).map(({ recipe, sell, buy }) => ({ recipe, sell: sell.name, buy: buy.map(b => [b.name, b.count]) })), [{ recipe: 77, sell: 'stick', buy: [['emerald', 3]] }])
})

test('player_enchant_options: under both names', () => {
  const option = { cost: 1, option_id: 5 }
  assert.deepEqual(after('player_enchant_options', { options: [option] }).enchantOptions, [option])
  assert.deepEqual(after('player_enchant_options', { enchant_options: [option] }).enchantOptions, [option])
})
