import assert from 'node:assert/strict'
import { test } from 'node:test'
import { after } from '../../test/receive.ts'

const position = { x: 1, y: 2, z: 3 }

test('a block breaks, faster, and no longer', async () => {
  const state = await after('level_event', { event: 'block_start_break', position, data: 6553.5 })
  assert.deepEqual([...state.breaking], [['1 2 3', 0.1]])
  await after('level_event', { event: 'block_break_speed', position, data: 65535 }, state)
  assert.deepEqual([...state.breaking], [['1 2 3', 1]])
  await after('level_event', { event: 'block_stop_break', position, data: 0 }, state)
  assert.equal(state.breaking.size, 0)
})
