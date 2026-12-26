import assert from 'node:assert/strict'
import { test } from 'node:test'
import { after, world } from '../../test/receive.ts'

test('nothing of the last dimension is left but the blobs', async () => {
  const state = world()
  state.blobs.set('1', Buffer.alloc(1))
  await after('change_dimension', { dimension: 1 }, state)
  assert.deepEqual([state.dimension, state.columns.size, state.blobs.size], [1, 0, 1])
})
