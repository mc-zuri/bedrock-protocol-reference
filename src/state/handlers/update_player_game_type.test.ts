import assert from 'node:assert/strict'
import { test } from 'node:test'
import { after } from '../../../test/support/receive.ts'

test('the game mode, when it is about this player', () => {
  const mode = (id: number) => after('update_player_game_type', { player_unique_id: id, gamemode: 'creative' }, { player: { uniqueId: -7n } }).player.gameMode
  assert.deepEqual([mode(-7), mode(8)], ['creative', 'survival'])
})
