import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createState, runtimeIdAt } from '../state.ts'
import { BIOMES, BORDER, sectionOf } from '../../test/bytes.ts'
import { after, context, id, VERSION, world } from '../../test/receive.ts'

const origin = { x: 0, y: 0, z: 0 }

test('sections around a place', async () => {
  const state = await after('level_chunk', { x: 0, z: 0, dimension: 0, cache_enabled: false, sub_chunk_count: -1, payload: Buffer.concat([BIOMES, BORDER]) }, createState(VERSION))
  await after('subchunk', {
    cache_enabled: false,
    origin,
    entries: [
      { dx: 0, dy: -4, dz: 0, result: 'success', payload: sectionOf('stone', -4) },
      { dx: 0, dy: 1, dz: 0, result: 'success_all_air', payload: Buffer.alloc(0) },
      { dx: 0, dy: 2, dz: 0, result: 'y_index_out_of_bounds', payload: Buffer.alloc(0) }
    ]
  }, state)
  assert.deepEqual([-64, -49, 16, 32].map(y => runtimeIdAt(state, context, { x: 5, y, z: 6 })), [id('stone'), id('stone'), id('air'), undefined])
})

test('the one section of 1.18.0', async () => {
  const state = await after('subchunk', { x: 0, y: 1, z: 0, cache_enabled: false, request_result: 'success', data: sectionOf('dirt', 1) })
  assert.equal(runtimeIdAt(state, context, { x: 0, y: 16, z: 0 }), id('dirt'))
})

test('a section with a blob waits for it, and then it is known', async () => {
  const cached = { cache_enabled: true, origin, entries: [{ dx: 0, dy: 0, dz: 0, result: 'success', payload: Buffer.alloc(0), blob_id: 9n }] }
  const state = await after('subchunk', cached)
  assert.equal(runtimeIdAt(state, context, origin), undefined)
  await after('client_cache_miss_response', { blobs: [{ hash: 9n, payload: sectionOf('stone', 0) }] }, state)
  assert.equal(runtimeIdAt(state, context, origin), id('stone'))
  const again = world()
  again.blobs = state.blobs
  await after('subchunk', cached, again)
  assert.equal(runtimeIdAt(again, context, origin), id('stone'))
})
