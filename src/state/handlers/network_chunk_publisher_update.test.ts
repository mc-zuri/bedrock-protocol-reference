import assert from 'node:assert/strict'
import { test } from 'node:test'
import { root } from '../../protocol/nbt.ts'
import { blockKey, columnAt } from '../world.ts'
import { after, world } from '../../../test/support/world.ts'

test('columns and block metadata outside of the area go', () => {
  const state = world()
  columnAt(state, 10, 0)
  state.loaded.set('0 0', 1).set('10 0', 2)
  const near = blockKey({ x: 1, y: 2, z: 3 }), far = blockKey({ x: 160, y: 2, z: 3 })
  state.blockEntities.set(near, root({}))
  state.blockEntities.set(far, root({}))
  state.breaking.set(far, 0.5)
  state.viewers.set(far, 1)
  after('network_chunk_publisher_update', { coordinates: { x: 0, y: 0, z: 0 }, radius: 64 }, state)
  assert.deepEqual([[...state.columns.keys()], [...state.loaded.keys()], [...state.blockEntities.keys()], state.breaking.size, state.viewers.size], [['0 0'], ['0 0'], [near], 0, 0])
  // when nothing is outside the area, nothing is evicted
  after('network_chunk_publisher_update', { coordinates: { x: 0, y: 0, z: 0 }, radius: 64 }, state)
  assert.deepEqual([...state.columns.keys()], ['0 0'])
})
