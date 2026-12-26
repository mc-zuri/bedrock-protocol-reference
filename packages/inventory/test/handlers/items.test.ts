// inventory_content, inventory_slot, inventory_transaction, item_stack_response, item_registry, start_game,
// creative_content, crafting_data
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { handlePacket } from '../../src/handlers/index.ts'
import { Inventory, own } from '../../src/inventory.ts'
import { createState } from '../../src/state.ts'
import { contextOf, EMPTY, packet, stack } from '../fake.ts'
import { after } from './receive.ts'

const slotsOf = (inventory: Inventory) => Object.fromEntries([...inventory.slots].map(([at, { name, count, stackId }]) => [at, `${count} ${name} #${stackId}`]))
const known = () => ({ inventory: new Inventory([['inventory 3', { name: 'diamond', count: 1, metadata: 0, stackId: 4 }]]) })

test('inventory_content: replaces everything in its window, and nothing else', () => {
  for (const [window, area] of [['inventory', 'inventory'], ['armor', 'armor'], ['offhand', 'offhand'], ['ui', 'ui']] as const) {
    const { inventory } = after('inventory_content', { window_id: window, input: [EMPTY, stack('stick', 2, 9)] }, known())
    assert.deepEqual(slotsOf(inventory), { ...(area !== 'inventory' && { 'inventory 3': '1 diamond #4' }), [`${area} 1`]: '2 stick #9' })
  }
})

test('inventory_content: fills the open screen, and is ignored for one that is not open', () => {
  const window = () => ({ id: 2, type: 'container', data: {}, filled: false } as const)
  const open = after('inventory_content', { window_id: 2, input: [stack('stick', 2, 9)] }, { window: { ...window() } })
  assert.deepEqual([slotsOf(open.inventory), open.window?.filled], [{ 'open 0': '2 stick #9' }, true])
  const other = after('inventory_content', { window_id: 7, input: [stack('stick', 2, 9)] }, { window: { ...window() } })
  assert.deepEqual([slotsOf(other.inventory), other.window?.filled], [{}, false])
})

test('inventory_slot: sets and empties a slot', () => {
  assert.deepEqual(slotsOf(after('inventory_slot', { window_id: 'inventory', slot: 0, item: stack('stick', 2, 9) }, known()).inventory), { 'inventory 3': '1 diamond #4', 'inventory 0': '2 stick #9' })
  assert.deepEqual(slotsOf(after('inventory_slot', { window_id: 'inventory', slot: 3, item: EMPTY }, known()).inventory), {})
})

test('inventory_transaction: what is picked up, in the form of each version', () => {
  const action = { source_type: 'container', inventory_id: 'inventory', slot: 0, old_item: EMPTY, new_item: stack('stick', 2, 9) }
  for (const transaction of [{ actions: [action] }, { actions: { network_ids: false, actions: [action] } }, { inventory_actions: [action] }]) {
    assert.deepEqual(slotsOf(after('inventory_transaction', { transaction }).inventory), { 'inventory 0': '2 stick #9' })
  }
  assert.deepEqual(slotsOf(after('inventory_transaction', { transaction: { actions: [{ ...action, source_type: 'world_interaction' }] } }).inventory), {})
})

test('item_stack_response: is kept by its id for the one who waits, and changes no slot', () => {
  const state = after('item_stack_response', { responses: [{ status: 'ok', request_id: -5, containers: [] }, { status: 49, request_id: -7 }] }, known())
  assert.deepEqual([...state.responses].map(([id, { status }]) => [id, status]), [[-5, 0], [-7, 49]])
  assert.deepEqual(slotsOf(state.inventory), { 'inventory 3': '1 diamond #4' })
})

test('confirm: takes counts, ids and damage of the answer, but not where a later request has been', () => {
  const inventory = new Inventory([['inventory 0', { name: 'iron_sword', count: 1, metadata: 0, stackId: -5 }], ['inventory 1', { name: 'stick', count: 1, metadata: 0, stackId: -7 }]])
  const slot = { container: 'hotbar', count: 1, stackId: 30, name: '', durability: 0 } as const
  inventory.confirm({ id: -5, status: 0, slots: [{ ...slot, slot: 0, durability: 12 }, { ...slot, slot: 1 }] })
  assert.deepEqual(inventory.at(own(0))?.nbt?.value['Damage'], { type: 'int', value: 12 })
  assert.deepEqual([inventory.at(own(0))?.stackId, inventory.at(own(1))?.stackId], [30, -7])
})

test('start_game and item_registry: the network ids of the items', () => {
  const context = contextOf('1.21.60'), state = createState()
  handlePacket({ name: 'item_registry', params: packet('item_registry', { itemstates: [{ name: 'minecraft:emerald', runtime_id: 700 }] }) }, state, context)
  assert.equal(context.items.networkId('emerald'), 700)
  handlePacket({ name: 'start_game', params: packet('start_game', { runtime_entity_id: 5, player_gamemode: 'creative', player_position: { x: 1, y: 2, z: 3 }, itemstates: [{ name: 'minecraft:emerald', runtime_id: 701 }] }) }, state, context)
  assert.deepEqual([state.entityId, state.gameMode, state.position.y, context.items.networkId('emerald')], [5n, 'creative', 2, 701])
})

test('creative_content: each entry with its id, whatever the version calls it', () => {
  for (const id of ['entry_id', 'runtime_id', 'stack_id']) {
    const { creative } = after('creative_content', { items: [{ [id]: 12, item: stack('diamond', 1, 0) }, { [id]: 13, item: EMPTY }] })
    assert.deepEqual(creative.map(e => [e.id, e.item.name]), [[12, 'diamond']])
  }
})

test('crafting_data: replaces the recipes', () => {
  const old = [{ id: 1, name: 'old', kind: 'shaped', station: 'crafting_table', ingredients: [], results: [], priority: 0 }]
  assert.deepEqual(after('crafting_data', { recipes: [] }, { recipes: old }).recipes, [])
})
