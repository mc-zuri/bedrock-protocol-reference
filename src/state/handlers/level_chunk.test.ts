import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createGlobals } from '../state.ts'
import { createWorld, runtimeIdAt } from '../world.ts'
import { BIOMES, BORDER } from '../../../test/support/chunk-bytes.ts'
import { after, emptyWorld, id } from '../../../test/support/world.ts'

const column = { x: 0, z: 0, dimension: 0, cache_enabled: false, payload: Buffer.concat([BIOMES, BORDER]) }

test('the client asks for all sections', () => {
  const state = after('level_chunk', { ...column, sub_chunk_count: -1 }, emptyWorld())
  assert.deepEqual(state.wanted.map(({ sections }) => [sections[0], sections.at(-1)]), [[-4, 19]])
  after('level_chunk', { ...column, sub_chunk_count: -1 }, state)
  assert.equal(state.wanted.length, 1, 'once')
})

test('or up to the highest one: over it is only air', () => {
  const state = after('level_chunk', { ...column, sub_chunk_count: -2, highest_subchunk_count: 3 }, emptyWorld())
  assert.deepEqual(state.wanted[0]?.sections, [-4, -3, -2, -1])
  assert.equal(runtimeIdAt(state, { x: 0, y: 0, z: 0 }), id('air'))
  assert.equal(runtimeIdAt(state, { x: 0, y: -1, z: 0 }), undefined)
})

test('highest_subchunk_count is an index from 1.19.20 to 1.26.20, else a count', () => {
  const highest = (version: string, value: number) =>
    after('level_chunk', { ...column, sub_chunk_count: -2, highest_subchunk_count: value }, createWorld(createGlobals(version).registry)).wanted[0]?.sections.at(-1)
  assert.deepEqual([highest('1.18.30', 5), highest('1.19.20', 4), highest('1.26.20', 4), highest('1.26.30', 5)], [0, 0, 0, 0])
})

test('the nether has 8 sections, from 0', () => {
  const state = after('level_chunk', { ...column, dimension: 1, sub_chunk_count: -1 }, emptyWorld())
  assert.deepEqual(state.wanted[0]?.sections, [0, 1, 2, 3, 4, 5, 6, 7])
})

test('a column with a blob waits for it', () => {
  const state = after('level_chunk', { ...column, cache_enabled: true, blobs: { hashes: [7n] }, sub_chunk_count: -1, payload: BORDER }, emptyWorld())
  assert.deepEqual([state.unanswered, state.waiting.length], [[7n], 1])
  after('client_cache_miss_response', { blobs: [{ hash: 7n, payload: BIOMES }] }, state)
  assert.equal(state.waiting.length, 0)
})

test('a corrupt column payload is recorded as a problem', () => {
  const state = emptyWorld()
  after('level_chunk', { ...column, sub_chunk_count: 1, payload: Buffer.from([0xff]) }, state)
  assert.equal(state.problems.length, 1)
})

test('it is known when blocks of a column have come', () => {
  const state = after('level_chunk', { ...column, cache_enabled: true, blobs: { hashes: [7n] }, sub_chunk_count: -1, payload: BORDER }, emptyWorld())
  assert.deepEqual([state.loads, state.loaded.size], [0, 0])
  after('client_cache_miss_response', { blobs: [{ hash: 7n, payload: BIOMES }] }, state)
  after('level_chunk', { ...column, x: 1, sub_chunk_count: -1 }, state)
  assert.deepEqual([state.loads, [...state.loaded]], [2, [['0 0', 1], ['1 0', 2]]])
})
