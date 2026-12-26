import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Wire, type PacketOut } from '../../src/protocol/wire.ts'
import { assertWritable } from './writable.ts'

test('a name that the version does not have is found', () => {
  const wire = new Wire('1.21.42')
  const action = (name: string) => ({ name: 'player_action', params: { runtime_entity_id: 1n, action: name, position: { x: 1, y: 2, z: 3 }, result_position: { x: 0, y: 0, z: 0 }, face: 1 } }) as PacketOut
  assertWritable(wire, action('start_break'))
  assert.throws(() => assertWritable(wire, action('no_such_action')), assert.AssertionError)
})
