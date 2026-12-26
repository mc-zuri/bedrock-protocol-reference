import assert from 'node:assert/strict'
import { test } from 'node:test'
import { clientCacheBlobStatus } from './client_cache_blob_status.ts'

test('says of each blob once whether the client has it', () => {
  assert.deepEqual(clientCacheBlobStatus({ unanswered: [1n, 2n, 2n, 3n], blobs: new Map([['2', Buffer.alloc(0)]]) }), { misses: 2, haves: 1, missing: [1n, 3n], have: [2n] })
})
