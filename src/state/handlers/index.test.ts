import assert from 'node:assert/strict'
import { test } from 'node:test'
import { inspect } from 'node:util'
import { applyPacket } from './index.ts'
import { packet } from '../../../test/support/fake-connection.ts'
import { stateOf } from '../../../test/support/fake.ts'

test('a packet without a handler changes nothing', () => {
  const state = stateOf(), seen = () => inspect({ ...state, globals: undefined, world: undefined }, { depth: 5 }), before = seen()
  applyPacket(state, { name: 'camera_shake', params: packet('camera_shake', { intensity: 5 }) })
  assert.equal(seen(), before)
})

test('what a handler fails at is a problem', () => {
  const state = stateOf()
  applyPacket(state, { name: 'container_open', params: packet('container_open', { window_type: 99, runtime_entity_id: 0n }) })
  assert.deepEqual(state.problems.map(e => e.message), ['Unknown window type 99'])
})
