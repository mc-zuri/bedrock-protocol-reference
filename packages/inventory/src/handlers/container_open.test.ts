import assert from 'node:assert/strict'
import { test } from 'node:test'
import { after, POSITION } from '../../test/receive.ts'

test('a block', () => {
  assert.deepEqual(after('container_open', { window_id: 2, window_type: 'anvil', coordinates: POSITION, runtime_entity_id: -1n }).window,
    { id: 2, type: 'anvil', position: POSITION, data: {}, filled: false })
})

test('an entity', () => {
  assert.equal(after('container_open', { window_id: 2, window_type: 'minecart_chest', coordinates: POSITION, runtime_entity_id: 9n }).window?.entityId, 9n)
})
