import assert from 'node:assert/strict'
import { test } from 'node:test'
import { FakeConnection, packet } from './fake-connection.ts'

test('it keeps what is sent, and tells every listener what is received', () => {
  const connection = new FakeConnection(), seen: unknown[] = []
  connection.emit('packet')
  for (const name of ['a', 'b']) connection.on('packet', value => { seen.push([name, value]) })
  connection.receive('container_close', packet('container_close', { window_id: 3 }))
  const data = { name: 'container_close', params: { window_id: 3 } }
  assert.deepEqual(seen, [['a', { data }], ['b', { data }]])
  connection.queue('container_close', { window_id: 3, window_type: 'anvil', server: false })
  connection.close()
  assert.deepEqual([connection.names(), connection.closed], [['container_close'], true])
})
