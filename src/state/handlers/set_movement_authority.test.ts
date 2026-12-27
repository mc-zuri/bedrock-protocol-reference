import assert from 'node:assert/strict'
import { test } from 'node:test'
import { after } from '../../../test/support/receive.ts'

test('updates movement authority when recognized', () => {
  assert.equal(after('set_movement_authority', { movement_authority: 'client' }).player.movementAuthority, 'client')
  assert.equal(after('set_movement_authority', { movement_authority: 'server_with_rewind' }).player.movementAuthority, 'server_with_rewind')
  assert.equal(after('set_movement_authority', { movement_authority: 99 }).player.movementAuthority, 'server')
})
