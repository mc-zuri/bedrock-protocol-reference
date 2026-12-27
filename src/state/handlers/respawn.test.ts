import assert from 'node:assert/strict'
import { test } from 'node:test'
import { POSITION, after } from '../../../test/support/receive.ts'

test('updates player position, zeroes pitch (keeping yaw), and flags teleport on respawn ready', () => {
  const modern = after('respawn', { state: 1, position: POSITION, runtime_entity_id: 1n }, { player: { rotation: { pitch: 45, yaw: 90 } } }).player
  assert.deepEqual([modern.position, modern.rotation, modern.teleported], [POSITION, { pitch: 0, yaw: 90 }, true])

  const named = after('respawn', { state: 'ready_to_spawn', position: POSITION, runtime_entity_id: 1n }).player
  assert.equal(named.teleported, true)

  const legacy = after('respawn', { state: 1, x: 4, y: 5, z: 6, runtime_entity_id: 1n }).player
  assert.deepEqual([legacy.position, legacy.teleported], [{ x: 4, y: 5, z: 6 }, true])

  const searching = after('respawn', { state: 0, position: POSITION, runtime_entity_id: 1n }).player
  assert.deepEqual([searching.position, searching.teleported], [{ x: 0, y: 0, z: 0 }, false])

  const empty = after('respawn', { state: 1, runtime_entity_id: 1n }).player
  assert.equal(empty.teleported, false)
})
