import assert from 'node:assert/strict'
import { test } from 'node:test'
import { columnAt } from '../state.ts'
import { after, context, world } from '../../test/receive.ts'

test('columns outside of the area go', async () => {
  const state = world()
  columnAt(state, context, 10, 0)
  await after('network_chunk_publisher_update', { coordinates: { x: 0, y: 0, z: 0 }, radius: 64 }, state)
  assert.deepEqual([...state.columns.keys()], ['0 0'])
})
