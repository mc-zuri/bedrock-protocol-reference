import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Inventory } from '../inventory.ts'
import { after, POSITION, windowOf } from '../../test/receive.ts'

test('a block', () => {
  assert.deepEqual(after('container_open', { window_id: 2, window_type: 'anvil', coordinates: POSITION, runtime_entity_id: -1n }).window,
    { id: 2, type: 'anvil', position: POSITION, data: {}, filled: false })
})

test('what was in the last screen is forgotten', () => {
  const item = { name: 'stick', count: 1, metadata: 0, stackId: 5 }
  const { inventory } = after('container_open', { window_id: 2, window_type: 'anvil', coordinates: POSITION, runtime_entity_id: -1n }, { window: windowOf('container'), inventory: new Inventory([['open 0', item], ['inventory 0', item]]) })
  assert.deepEqual([...inventory.slots.keys()], ['inventory 0'])
})

test('an entity', () => {
  assert.equal(after('container_open', { window_id: 2, window_type: 'minecart_chest', coordinates: POSITION, runtime_entity_id: 9n }).window?.entityId, 9n)
})
