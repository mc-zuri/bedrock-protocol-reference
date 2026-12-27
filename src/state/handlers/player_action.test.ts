import assert from 'node:assert/strict'
import { test } from 'node:test'
import { applyPacket } from './index.ts'
import { stateOf } from '../../../test/support/fake.ts'
import { packet } from '../../../test/support/fake-connection.ts'
import type { PacketIn } from '../../protocol/wire.ts'

test('the server is done with a change of the dimension', () => {
  const state = stateOf()
  const say = (action: string) => { applyPacket(state, { name: 'player_action', params: packet('player_action', { action }) } as PacketIn) }
  say('dimension_change_ack')
  assert.equal(state.player.travel, undefined)
  state.player.travel = { arrived: false, stage: 'new' }
  say('jump')
  assert.equal(state.player.travel.arrived, false)
  say('dimension_change_ack')
  assert.equal(state.player.travel.arrived, true)
})
