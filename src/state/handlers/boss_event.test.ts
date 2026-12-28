import assert from 'node:assert/strict'
import { test } from 'node:test'
import { applyPacket } from './index.ts'
import { packet } from '../../../test/support/fake-connection.ts'
import { entityOf, stateOf } from '../../../test/support/fake.ts'
import { answerBar } from '../../protocol/codecs/boss_event.ts'

test('the bar of a boss that the client knows is answered, by both names of its id', () => {
  const state = stateOf({ player: { uniqueId: 7n } }), shows = (more: object, type = 'show_bar') => { applyPacket(state, { name: 'boss_event', params: packet('boss_event', { type, title: 'Dragon', ...more }) }) }
  state.entities.set(2n, entityOf('ender_dragon', 20n))
  shows({ boss_entity_id: 20n })
  shows({ target_entity_id: 20n })
  shows({ boss_entity_id: 20n, title: undefined }, 'hide_bar')
  shows({ boss_entity_id: 21n })
  shows({})
  assert.deepEqual([state.problems, state.player.bosses], [[], [true, true, false].map(shown => ({ id: 20n, title: shown ? 'Dragon' : '', shown }))])
  const said = state.player.bosses.map(boss => answerBar(state.player, boss))
  assert.deepEqual(said.map(({ type }) => type), ['register_player', 'register_player', 'unregister_player'])
  assert.equal('player_id' in said[0]! && said[0].player_id, 7n)
})
