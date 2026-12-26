import assert from 'node:assert/strict'
import { test } from 'node:test'
import { after } from '../../../test/support/receive.ts'

test('the game mode', () => {
  const mode = (gamemode: string) => after('set_player_game_type', { gamemode }, { player: { gameMode: 'adventure' } }).player.gameMode
  assert.deepEqual([mode('creative'), mode('fallback')], ['creative', 'survival']) // survival is the world's
})
