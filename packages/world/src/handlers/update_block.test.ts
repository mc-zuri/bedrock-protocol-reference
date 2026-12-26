import assert from 'node:assert/strict'
import { test } from 'node:test'
import { runtimeIdAt } from '../state.ts'
import { after, context, id } from '../../test/receive.ts'

const at = { x: 1, y: -2, z: 3 }

test('a block, in one of two layers', async () => {
  const state = await after('update_block', { position: at, block_runtime_id: id('stone'), layer: 0 })
  await after('update_block', { position: at, block_runtime_id: id('water'), layer: 1 }, state)
  assert.deepEqual([runtimeIdAt(state, context, at), runtimeIdAt(state, context, at, 1)], [id('stone'), id('water')])
})

test('the fields of 1.16.201', async () => {
  assert.equal(runtimeIdAt(await after('update_block', { coordinates: at, block_runtime_id: id('water'), storage: 1 }), context, at, 1), id('water'))
})

test('nothing without a position', async () => { assert.equal(runtimeIdAt(await after('update_block', { block_runtime_id: 1 }), context, at), undefined) })
