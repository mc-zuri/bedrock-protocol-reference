import assert from 'node:assert/strict'
import { test } from 'node:test'
import { after } from '../../test/receive.ts'

const position = { x: 1, y: 2, z: 3 }

test('a chest is open while a player looks into it', async () => {
  const state = await after('block_event', { position, type: 'change_state', data: 2 })
  assert.deepEqual([...state.viewers], [['1 2 3', 2]])
  await after('block_event', { position, type: 'change_state', data: 0 }, state)
  assert.equal(state.viewers.size, 0)
})

test('a sound changes nothing', async () => { assert.equal((await after('block_event', { position, type: 'sound', data: 1 })).viewers.size, 0) })
