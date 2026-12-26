import assert from 'node:assert/strict'
import { test } from 'node:test'
import { runtimeIdAt } from '../state.ts'
import { after, context, id } from '../../test/receive.ts'

test('blocks of both layers', async () => {
  const position = { x: 1, y: -60, z: 3 }
  const state = await after('update_subchunk_blocks', { x: 0, y: -64, z: 0, blocks: [{ position, runtime_id: id('oak_fence') }], extra: [{ position, runtime_id: id('water') }] })
  assert.deepEqual([runtimeIdAt(state, context, position), runtimeIdAt(state, context, position, 1)], [id('oak_fence'), id('water')])
})
