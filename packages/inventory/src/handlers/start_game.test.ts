import assert from 'node:assert/strict'
import { test } from 'node:test'
import { handlePacket } from './index.ts'
import { createState } from '../state.ts'
import { contextOf, packet } from '../../test/fake.ts'
import { POSITION } from '../../test/receive.ts'

test('the player, and the network ids of the items', () => {
  const context = contextOf('1.21.42'), state = createState()
  const start = (more: object) => handlePacket({ name: 'start_game', params: packet('start_game', { runtime_entity_id: 5, player_gamemode: 'creative', ...more }) }, state, context)
  start({ player_position: POSITION, itemstates: [{ name: 'minecraft:emerald', runtime_id: 701 }] })
  assert.deepEqual([state.entityId, state.gameMode, state.position, context.items.networkId('emerald')], [5n, 'creative', POSITION, 701])
  start({}) // the items are in item_registry from 1.21.60
  assert.deepEqual([state.position, context.items.networkId('emerald')], [POSITION, 701])
})
