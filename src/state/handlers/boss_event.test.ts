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

test('a bar is there until it is hidden or its boss is gone, also when the client does not know the entity', () => {
  const state = stateOf(), says = (type: string, more: object = {}) => { applyPacket(state, { name: 'boss_event', params: packet('boss_event', { boss_entity_id: 20n, type, ...more }) }); return state.bosses.get(20n)?.progress }
  assert.deepEqual([says('set_bar_progress', { progress: 0.5 }), says('show_bar', { title: 'Dragon', progress: 1 }), says('set_bar_progress', { progress: 0.5 }), says('hide_bar'), says('show_bar', { progress: 1 })], [undefined, 1, 0.5, undefined, 1])
  applyPacket(state, { name: 'remove_entity', params: packet('remove_entity', { entity_id_self: 20n }) })
  assert.equal(state.bosses.size, 0)
})
