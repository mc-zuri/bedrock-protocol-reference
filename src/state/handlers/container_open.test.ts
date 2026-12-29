import assert from 'node:assert/strict'
import { test } from 'node:test'
import { InventoryState } from '../inventory.ts'
import { entityOf } from '../../../test/support/fake.ts'
import { POSITION, after, windowOf } from '../../../test/support/receive.ts'

test('a block', () => {
  assert.deepEqual(after('container_open', { window_id: 2, window_type: 'anvil', coordinates: POSITION, runtime_entity_id: -1n }).screen.window,
    { id: 2, type: 'anvil', position: POSITION, data: {}, filled: false })
})

test('what was in the last screen is forgotten', () => {
  const item = { name: 'stick', count: 1, metadata: 0, stackId: 5 }
  const { inventory, screen } = after('container_open', { window_id: 2, window_type: 'anvil', coordinates: POSITION, runtime_entity_id: -1n }, {
    window: windowOf('container'),
    enchantOptions: [{} as never],
    offers: [{}],
    inventory: new InventoryState([['open 0', item], ['inventory 0', item]])
  })
  assert.deepEqual([[...inventory.slots.keys()], screen.enchantOptions, screen.offers], [['inventory 0'], [], []])
})

test('an entity', () => {
  assert.equal(after('container_open', { window_id: 2, window_type: 'minecart_chest', coordinates: POSITION, runtime_entity_id: -9n }, { entities: new Map([[3n, entityOf('chest_minecart', -9n)]]) }).screen.window?.entityId, 3n)
})
