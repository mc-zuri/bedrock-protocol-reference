import assert from 'node:assert/strict'
import { test } from 'node:test'
import { applyPacket } from './index.ts'
import { stateOf } from '../../../test/support/fake.ts'
import { packet } from '../../../test/support/fake-connection.ts'
import type { PacketIn } from '../../protocol/wire.ts'
import { after, world } from '../../../test/support/world.ts'

test('nothing of the last dimension is left but the blobs', () => {
  const state = world()
  state.blobs.set('1', Buffer.alloc(1))
  after('change_dimension', { dimension: 1, position: { x: 0, y: 0, z: 0 } }, state)
  assert.deepEqual([state.dimension, state.columns.size, state.blobs.size], [1, 0, 1])
})

test('the player stands still at its place there', () => {
  const state = stateOf({ player: { velocity: { x: 1, y: 1, z: 1 } } })
  applyPacket(state, { name: 'change_dimension', params: packet('change_dimension', { dimension: 1, position: { x: 1, y: 2, z: 3 }, loading_screen_id: 4 }) } as PacketIn)
  const { position, velocity, travel } = state.player
  assert.deepEqual([position.x, position.y.toFixed(2), position.z, velocity, travel], [1, '3.62', 3, { x: 0, y: 0, z: 0 }, { screen: 4, arrived: false, stage: 'new' }])
})
