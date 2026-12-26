import assert from 'node:assert/strict'
import { test } from 'node:test'
import { inspect } from 'node:util'
import { handlePacket } from './index.ts'
import { createState } from '../state.ts'
import { contextOf, packet } from '../../test/fake.ts'

test('a packet without a handler changes nothing', () => {
  const state = createState(), before = createState()
  handlePacket({ name: 'set_time', params: packet('set_time', { time: 5 }) }, state, contextOf('1.21.42'))
  assert.equal(inspect(state, { depth: 5 }), inspect(before, { depth: 5 }))
})
