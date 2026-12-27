import assert from 'node:assert/strict'
import { test } from 'node:test'
import { after } from '../../../test/support/receive.ts'

test('marks the player spawned on player_spawn only', () => {
  assert.equal(after('play_status', { status: 'login_success' }).player.spawned, false)
  assert.equal(after('play_status', { status: 'player_spawn' }).player.spawned, true)
})
