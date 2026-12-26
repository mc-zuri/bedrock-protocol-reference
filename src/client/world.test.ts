import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Client } from './client.ts'
import { ManualClock } from './clock.ts'
import { FakeConnection } from '../../test/support/fake-connection.ts'
import { VERSION } from '../../test/support/world.ts'

function playing () {
  const connection = new FakeConnection(), client = new Client(connection, VERSION, { clock: new ManualClock() })
  return { connection, client, world: client.world }
}

test('what a block has besides its states', () => {
  const { connection, client, world } = playing(), nbt = { type: 'compound', name: '', value: {} }, position = { x: 1, y: 2, z: 3 }
  connection.receive('block_entity_data', { position, nbt })
  client.step()
  assert.deepEqual([world.blockEntityAt(position), world.blockEntityAt({ x: 0, y: 0, z: 0 })], [nbt, undefined])
})
