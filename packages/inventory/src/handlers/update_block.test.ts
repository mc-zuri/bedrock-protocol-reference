import assert from 'node:assert/strict'
import { test } from 'node:test'
import { after, POSITION } from '../../test/receive.ts'

test('the block at a position, under both names', () => {
  const blocks = [{ position: POSITION }, { coordinates: POSITION }, {}].map(where => after('update_block', { ...where, block_runtime_id: 5 }).blocks.get('1 2 3'))
  assert.deepEqual(blocks, [5, 5, undefined])
})
