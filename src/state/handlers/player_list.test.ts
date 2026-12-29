import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { PacketsIn } from '../../protocol/packets.ts'
import { stateOf } from '../../../test/support/fake.ts'
import { playerList } from './player_list.ts'

test('who joins and leaves, in both forms', () => {
  const state = stateOf(), said = (records: object) => { playerList(state, { records } as PacketsIn['player_list']); return [...state.listed] }
  const one = { uuid: 'a', entity_unique_id: 1n, username: 'One', xbox_user_id: '11' }, two = { uuid: 'b', entity_unique_id: 2n, username: 'Two', xbox_user_id: '' }
  const first = [1n, { name: 'One', xuid: '11', uuid: 'a' }], second = [2n, { name: 'Two', xuid: '', uuid: 'b' }]
  assert.deepEqual(said({ type: 'add', records: [one, undefined] }), [first])
  assert.deepEqual(said([two]), [first, second])
  assert.deepEqual(said([{ uuid: 'a' }]), [second])
})
