import assert from 'node:assert/strict'
import { test } from 'node:test'
import { after } from '../../../test/support/receive.ts'

test('updates player velocity only for the local player', () => {
  const velocity = { x: 0.5, y: 0.4, z: -0.2 }
  assert.deepEqual(after('set_entity_motion', { runtime_entity_id: 5n, velocity }, { player: { entityId: 5n } }).player.velocity, velocity)
  assert.deepEqual(after('set_entity_motion', { runtime_entity_id: 9n, velocity }, { player: { entityId: 5n } }).player.velocity, { x: 0, y: 0, z: 0 })
})
