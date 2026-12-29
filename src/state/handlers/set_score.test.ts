import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { PacketsIn } from '../../protocol/packets.ts'
import { stateOf } from '../../../test/support/fake.ts'
import { removeObjective } from './remove_objective.ts'
import { setDisplayObjective } from './set_display_objective.ts'
import { setScore } from './set_score.ts'

function board () {
  const state = stateOf(), { shown, scores } = state.scoreboard
  const says = (packet: object) => { setScore(state, packet as PacketsIn['set_score']); return [...scores].map(([name, lines]) => [name, [...lines]]) }
  const shows = (display_slot: string, objective_name: string, sort_order = 1) => {
    setDisplayObjective(state, { display_slot, objective_name, display_name: objective_name.toUpperCase(), criteria_name: 'dummy', sort_order } as PacketsIn['set_display_objective'])
    return [...shown]
  }
  return { state, shown, scores, says, shows }
}

const PLAYER = { scoreboard_id: 1n, objective_name: 'kills', score: 5, entry_type: 'player', entity_unique_id: 7n }, FAKE = { scoreboard_id: 2n, objective_name: 'kills', score: 3, entry_type: 'fake_player', custom_name: 'Nobody' }
const LINES = [['kills', [[1n, { score: 5, entityId: 7n }], [2n, { score: 3, name: 'Nobody' }]]]]

test('the lines of an objective in the forms of all versions', () => {
  assert.deepEqual([board().says({ entries: { type: 'change', entries: [PLAYER, FAKE] } }), board().says({ action: 'change', entries: [PLAYER, FAKE] }), board().says({ entries: [PLAYER, FAKE] })], [LINES, LINES, LINES])
  for (const gone of [{ entries: { type: 'remove', entries: [FAKE] } }, { action: 'remove', entries: [FAKE] }, { entries: [{ entry_type: 'remove', scoreboard_id: 2n }] }, { entries: [{ entry_type: 'remove', scoreboard_id: 2n, objective_name: 'kills' }] }]) {
    const { says } = board()
    says({ entries: [PLAYER, FAKE] })
    assert.deepEqual(says(gone), [['kills', [[1n, { score: 5, entityId: 7n }]]]])
  }
  const { says } = board()
  says({ entries: [PLAYER] })
  assert.deepEqual(says({ entries: [{ entry_type: 'remove', scoreboard_id: 1n, objective_name: 'deaths' }] }), [LINES[0]!.with(1, [[1n, { score: 5, entityId: 7n }]])])
  assert.deepEqual(board().says({ entries: [{ scoreboard_id: 1n, entry_type: 'player' }] }), [['', [[1n, { score: 0 }]]]])
})

test('where an objective is shown, until it goes', () => {
  const { state, shown, scores, says, shows } = board(), kills = { objective: 'kills', title: 'KILLS', criteria: 'dummy', ascending: false }
  says({ entries: [PLAYER] })
  assert.deepEqual(shows('sidebar', 'kills'), [['sidebar', kills]])
  assert.deepEqual(shows('list', 'deaths', 0).at(-1), ['list', { objective: 'deaths', title: 'DEATHS', criteria: 'dummy', ascending: true }])
  assert.equal(shows('list', '').length, 1)
  shows('list', 'deaths')
  removeObjective(state, { objective_name: 'kills' })
  assert.deepEqual([[...shown.keys()], scores.size], [['list'], 0])
})
