import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createState, runtimeIdAt } from '../state.ts'
import { BIOMES, BORDER } from '../../test/bytes.ts'
import { after, context, id, VERSION } from '../../test/receive.ts'

const column = { x: 0, z: 0, dimension: 0, cache_enabled: false, payload: Buffer.concat([BIOMES, BORDER]) }

test('the client asks for all sections', async () => {
  const state = await after('level_chunk', { ...column, sub_chunk_count: -1 }, createState(VERSION))
  assert.deepEqual(state.wanted.map(({ sections }) => [sections[0], sections.at(-1)]), [[-4, 19]])
  await after('level_chunk', { ...column, sub_chunk_count: -1 }, state)
  assert.equal(state.wanted.length, 1, 'once')
})

test('or up to the highest one: over it is only air', async () => {
  const state = await after('level_chunk', { ...column, sub_chunk_count: -2, highest_subchunk_count: 3 }, createState(VERSION))
  assert.deepEqual(state.wanted[0]?.sections, [-4, -3, -2, -1])
  assert.equal(runtimeIdAt(state, context, { x: 0, y: 0, z: 0 }), id('air'))
  assert.equal(runtimeIdAt(state, context, { x: 0, y: -1, z: 0 }), undefined)
})

test('the nether has 8 sections, from 0', async () => {
  const state = await after('level_chunk', { ...column, dimension: 1, sub_chunk_count: -1 }, createState(VERSION))
  assert.deepEqual(state.wanted[0]?.sections, [0, 1, 2, 3, 4, 5, 6, 7])
})

test('a column with a blob waits for it', async () => {
  const state = await after('level_chunk', { ...column, cache_enabled: true, blobs: { hashes: [7n] }, sub_chunk_count: -1, payload: BORDER }, createState(VERSION))
  assert.deepEqual([state.unanswered, state.waiting.length], [[7n], 1])
  await after('client_cache_miss_response', { blobs: [{ hash: 7n, payload: BIOMES }] }, state)
  assert.equal(state.waiting.length, 0)
})
