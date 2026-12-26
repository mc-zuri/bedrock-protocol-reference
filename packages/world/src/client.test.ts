import assert from 'node:assert/strict'
import { test } from 'node:test'
import { FakeConnection } from '@bedrock-reference/testing'
import { WorldClient } from './client.ts'
import { BIOMES, BORDER, sectionOf } from '../test/bytes.ts'
import { VERSION } from '../test/receive.ts'

test('asks for the sections and the blobs that it needs, in the order of the packets', async () => {
  const connection = new FakeConnection(), world = new WorldClient(connection, VERSION)
  connection.receive('start_game', { dimension: 'overworld' })
  connection.receive('level_chunk', { x: 0, z: 0, dimension: 0, cache_enabled: true, blobs: { hashes: [7n] }, sub_chunk_count: -2, highest_subchunk_count: 0, payload: BORDER })
  await world.settled()
  assert.deepEqual(connection.names(), ['client_cache_blob_status', 'subchunk_request'])
  assert.partialDeepStrictEqual(connection.sent[0]?.params, { misses: 1, haves: 0, missing: [7n] })
  connection.receive('client_cache_miss_response', { blobs: [{ hash: 7n, payload: BIOMES }] })
  connection.receive('subchunk', { cache_enabled: false, origin: { x: 0, y: 0, z: 0 }, entries: [{ dx: 0, dy: -4, dz: 0, result: 'success', payload: sectionOf('stone', -4) }] })
  await world.settled()
  assert.deepEqual([world.blockAt({ x: 1, y: -64, z: 1 }), world.blockAt({ x: 100, y: 0, z: 0 }), world.errors], ['stone', undefined, []])
})

test('a packet that can not be read is an error, and the next ones are handled', async () => {
  const connection = new FakeConnection(), world = new WorldClient(connection, VERSION)
  connection.receive('subchunk', { cache_enabled: false, x: 0, y: 0, z: 0, request_result: 'success', data: Buffer.from([99]) })
  connection.receive('change_dimension', { dimension: 1 })
  await world.settled()
  assert.deepEqual([world.errors.length, world.state.dimension], [1, 1])
})
