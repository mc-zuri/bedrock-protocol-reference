import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { test } from 'node:test'
import { connect } from './connection.ts'

test('connect: a bedrock-protocol client, offline when nothing else is asked for', t => {
  const createClient = t.mock.method(createRequire(import.meta.url)('bedrock-protocol') as { createClient: (options: object) => object }, 'createClient', (options: object) => options)
  const options = { host: 'localhost', port: 19132, version: '1.21.42' }
  connect(options)
  connect({ ...options, username: 'Tester', offline: false })
  assert.deepEqual(createClient.mock.calls.map(call => call.result), [
    { ...options, offline: true, username: 'Reference', skipPing: true },
    { ...options, offline: false, username: 'Tester', skipPing: true }
  ])
})
