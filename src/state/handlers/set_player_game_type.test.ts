import assert from 'node:assert/strict'
import { test } from 'node:test'
import { after } from '../../../test/support/receive.ts'

test('the game mode', () => {
  assert.equal(after('set_player_game_type', { gamemode: 'creative' }).player.gameMode, 'creative')
})
