import assert from 'node:assert/strict'
import { test } from 'node:test'
import { applyPacket } from './index.ts'
import { packet } from '../../../test/support/fake-connection.ts'
import { stateOf } from '../../../test/support/fake.ts'
import { after } from '../../../test/support/receive.ts'

test('the game mode', () => {
  const mode = (gamemode: string) => after('set_player_game_type', { gamemode }, { player: { gameMode: 'adventure' } }).player.gameMode
  assert.deepEqual([mode('creative'), mode('fallback')], ['creative', 'survival']) // survival is the world's
})

test('who flies goes on in creative, and not in survival', () => {
  const state = stateOf(), { player: { abilities } } = state
  const mode = (gamemode: string) => { applyPacket(state, { name: 'set_player_game_type', params: packet('set_player_game_type', { gamemode }) }); return [abilities.mayFly, abilities.flying] }
  assert.deepEqual(mode('creative'), [true, false])
  abilities.flying = true
  assert.deepEqual([mode('creative'), mode('survival')], [[true, true], [false, false]])
})
