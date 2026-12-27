import assert from 'node:assert/strict'
import { test } from 'node:test'
import { applyPacket } from './index.ts'
import { packet } from '../../../test/support/fake-connection.ts'
import { entityOf, stateOf } from '../../../test/support/fake.ts'
import { registerPlayer } from '../../protocol/codecs/boss_event.ts'

test('the bar of a boss that the client knows is answered, by both names of its id', () => {
  const state = stateOf({ player: { uniqueId: 7n } }), shows = (more: object, type = 'show_bar') => { applyPacket(state, { name: 'boss_event', params: packet('boss_event', { type, title: 'Dragon', ...more }) }) }
  state.entities.set(2n, entityOf('ender_dragon', 20n))
  shows({ boss_entity_id: 20n })
  shows({ target_entity_id: 20n })
  shows({ boss_entity_id: 20n }, 'hide_bar')
  shows({ boss_entity_id: 21n })
  shows({})
  assert.deepEqual([state.problems, state.player.bosses], [[], [{ id: 20n, title: 'Dragon' }, { id: 20n, title: 'Dragon' }]])
  const said = registerPlayer(state.player, state.player.bosses[0]!)
  assert.deepEqual([said.type, 'player_id' in said && said.player_id], ['register_player', 7n])
})
