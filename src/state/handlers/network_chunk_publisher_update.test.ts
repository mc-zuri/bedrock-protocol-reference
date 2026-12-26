import assert from 'node:assert/strict'
import { test } from 'node:test'
import { columnAt } from '../world.ts'
import { after, world } from '../../../test/support/world.ts'

test('columns outside of the area go', () => {
  const state = world()
  columnAt(state, 10, 0)
  after('network_chunk_publisher_update', { coordinates: { x: 0, y: 0, z: 0 }, radius: 64 }, state)
  assert.deepEqual([...state.columns.keys()], ['0 0'])
})
