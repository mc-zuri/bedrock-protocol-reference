import assert from 'node:assert/strict'
import { test } from 'node:test'
import { runtimeIdAt } from '../world.ts'
import { after, id } from '../../../test/support/world.ts'

const position = { x: 1, y: 2, z: 3 }

test('a block becomes an entity: its id is unsigned', () => {
  const state = after('update_block_synced', { position, block_runtime_id: id('air'), layer: 0, entity_unique_id: 2n ** 64n - 5n, transition_type: 'create' })
  assert.deepEqual([...state.falling], [[-5n, { position, transition: 'create', runtimeId: id('air') }]])
  assert.equal(runtimeIdAt(state, position), id('air'))
})

test('the fields of 1.16.201', () => {
  const state = after('update_block_synced', { coordinates: position, block_runtime_id: id('sand'), data_layer_id: 0, entity_unique_id: 5n, transition_type: 'destroy' })
  assert.equal(runtimeIdAt(state, position), id('sand'))
})

test('nothing without a position', () => { assert.equal((after('update_block_synced', { entity_unique_id: 5n })).falling.size, 0) })
