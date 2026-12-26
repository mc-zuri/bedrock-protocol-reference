import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Wire } from './wire.ts'

test('a packet is read as it was written, and to its last byte', () => {
  const wire = new Wire('1.21.42')
  const bytes = wire.write({ name: 'container_close', params: { window_id: 3, window_type: 'anvil', server: false } })
  const { name, params } = wire.read(bytes)
  assert.deepEqual([name, 'window_id' in params && params.window_id], ['container_close', 3])
  assert.throws(() => wire.read(Buffer.concat([bytes, Buffer.from([0])])), /container_close: read \d+ of \d+ bytes/)
})
