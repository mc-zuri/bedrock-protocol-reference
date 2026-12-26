// add_entity, remove_entity, move_player, correct_player_move_prediction, update_block, set_player_game_type
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { inspect } from 'node:util'
import { handlePacket } from '../../src/handlers/index.ts'
import { createState } from '../../src/state.ts'
import { contextOf, packet } from '../fake.ts'
import { after } from './receive.ts'

const POSITION = { x: 1, y: 2, z: 3 }

test('add_entity and remove_entity: under the names of all versions', () => {
  const entity = { type: 'minecraft:horse', uniqueId: 90n, position: POSITION }
  for (const params of [{ runtime_id: 9n, unique_id: 90n, position: POSITION }, { runtime_entity_id: 9n, entity_id_self: 90n, ...POSITION }]) {
    assert.deepEqual([...after('add_entity', { entity_type: 'minecraft:horse', ...params }).entities], [[9n, entity]])
  }
  assert.equal(after('remove_entity', { entity_id_self: 90n }, { entities: new Map([[9n, entity]]) }).entities.size, 0)
  assert.equal(after('remove_entity', { entity_id_self: 9n }, { entities: new Map([[9n, entity]]) }).entities.size, 1)
})

test('move_player: a teleport of this player only', () => {
  const moved = after('move_player', { runtime_id: 1, position: POSITION }, { entityId: 1n })
  assert.deepEqual([moved.position, moved.teleported], [POSITION, true])
  const other = after('move_player', { runtime_id: 2, position: POSITION }, { entityId: 1n })
  assert.deepEqual([other.position.y, other.teleported], [0, false])
})

test('correct_player_move_prediction, update_block, set_player_game_type', () => {
  assert.deepEqual(after('correct_player_move_prediction', { position: POSITION }).position, POSITION)
  assert.equal(after('update_block', { position: POSITION, block_runtime_id: 5 }).blocks.get('1 2 3'), 5)
  assert.equal(after('update_block', { coordinates: POSITION, block_runtime_id: 5 }).blocks.get('1 2 3'), 5)
  assert.equal(after('set_player_game_type', { gamemode: 'creative' }).gameMode, 'creative')
})

test('a packet without a handler changes nothing', () => {
  const state = createState(), before = createState()
  handlePacket({ name: 'set_time', params: packet('set_time', { time: 5 }) }, state, contextOf('1.21.42'))
  assert.equal(inspect(state, { depth: 5 }), inspect(before, { depth: 5 }))
})
