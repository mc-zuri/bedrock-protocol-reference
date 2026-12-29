import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Client } from '../client.ts'
import { ManualClock, settled } from '../clock.ts'
import { BIOMES, BORDER, sectionOf } from '../../../test/support/chunk-bytes.ts'
import { FakeConnection } from '../../../test/support/fake-connection.ts'
import { VERSION } from '../../../test/support/world.ts'

function playing () {
  const connection = new FakeConnection(), client = new Client(connection, VERSION, { clock: new ManualClock() })
  return { connection, client, world: client.world }
}

test('asks for the sections and the blobs that it needs, once in a tick', () => {
  const { connection, client, world } = playing()
  connection.receive('start_game', { entity_id: 1n, runtime_entity_id: 1n, dimension: 'overworld', itemstates: [] })
  for (const [x, hash] of [[0, 7n], [1, 8n]] as const) {
    connection.receive('level_chunk', { x, z: 0, dimension: 0, cache_enabled: true, blobs: { hashes: [hash] }, sub_chunk_count: -2, highest_subchunk_count: 0, payload: BORDER })
  }
  assert.deepEqual(connection.names(), [])
  client.step()
  assert.deepEqual(connection.names(), ['client_cache_blob_status', 'subchunk_request', 'subchunk_request'])
  assert.partialDeepStrictEqual(connection.sent[0]?.params, { misses: 2, haves: 0, missing: [7n, 8n] })
  connection.receive('client_cache_miss_response', { blobs: [{ hash: 7n, payload: BIOMES }] })
  connection.receive('subchunk', { cache_enabled: false, origin: { x: 0, y: 0, z: 0 }, entries: [{ dx: 0, dy: -4, dz: 0, result: 'success', payload: sectionOf('stone', -4) }] })
  client.step()
  assert.deepEqual([world.blockAt({ x: 1, y: -64, z: 1 })?.name, world.blockAt({ x: 100, y: 0, z: 0 }), client.problems], ['stone', undefined, []])
  assert.equal(connection.sent.length, 3)
})

test('a section that can not be read is a problem, and the next packets are handled', async () => {
  const { connection, client } = playing()
  connection.receive('subchunk', { cache_enabled: false, x: 0, y: 0, z: 0, request_result: 'success', data: Buffer.from([99]) })
  connection.receive('change_dimension', { dimension: 1, position: { x: 0, y: 0, z: 0 } })
  client.step()
  await settled()
  client.step()
  assert.deepEqual([client.problems.length, client.state.world.dimension], [1, 1])
})
