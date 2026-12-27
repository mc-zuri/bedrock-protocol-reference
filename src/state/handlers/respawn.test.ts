import assert from 'node:assert/strict'
import { test } from 'node:test'
import { POSITION, after } from '../../../test/support/receive.ts'

test('updates player position and flags teleport on respawn ready (state 1)', () => {
  const modern = after('respawn', { state: 1, position: POSITION, runtime_entity_id: 1n }).player
  assert.deepEqual([modern.position, modern.teleported], [POSITION, true])

  const legacy = after('respawn', { state: 1, x: 4, y: 5, z: 6, runtime_entity_id: 1n }).player
  assert.deepEqual([legacy.position, legacy.teleported], [{ x: 4, y: 5, z: 6 }, true])

  const searching = after('respawn', { state: 0, position: POSITION, runtime_entity_id: 1n }).player
  assert.deepEqual([searching.position, searching.teleported], [{ x: 0, y: 0, z: 0 }, false])

  const empty = after('respawn', { state: 1, runtime_entity_id: 1n }).player
  assert.equal(empty.teleported, false)
})
