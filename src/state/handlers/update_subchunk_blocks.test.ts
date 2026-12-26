import assert from 'node:assert/strict'
import { test } from 'node:test'
import { runtimeIdAt } from '../world.ts'
import { after, id } from '../../../test/support/world.ts'

test('blocks of both layers', () => {
  const position = { x: 1, y: -60, z: 3 }
  const state = after('update_subchunk_blocks', { x: 0, y: -64, z: 0, blocks: [{ position, runtime_id: id('oak_fence') }], extra: [{ position, runtime_id: id('water') }] })
  assert.deepEqual([runtimeIdAt(state, position), runtimeIdAt(state, position, 1)], [id('oak_fence'), id('water')])
})
