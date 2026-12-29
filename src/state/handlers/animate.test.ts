import assert from 'node:assert/strict'
import { test } from 'node:test'
import { packet } from '../../../test/support/fake-connection.ts'
import { stateOf } from '../../../test/support/fake.ts'
import { animate } from './animate.ts'
import { setEntityData } from './set_entity_data.ts'

test('the server puts the player to bed, and wakes it: the client says so each time', () => {
  const state = stateOf({ player: { entityId: 1n } }), { player } = state, bed = { x: 2, y: 100, z: 0 }
  const data = (...metadata: Array<{ key: string, value: unknown }>) => { setEntityData(state, packet('set_entity_data', { runtime_entity_id: 1n, metadata })) }
  const wakes = (id: bigint, action = 'wake_up') => { animate(state, packet('animate', { action_id: action, runtime_entity_id: id })) }
  // where the bed is, is not known
  data({ key: 'player_flags', value: 2 })
  assert.equal(player.bed, undefined)
  data({ key: 'player_flags', value: 2 }, { key: 'player_bed_position', value: bed })
  data({ key: 'player_flags', value: 2 })
  assert.deepEqual([player.bed, player.sleepSays], [bed, ['start_sleeping']])
  wakes(2n)
  wakes(1n, 'swing_arm')
  assert.equal(player.bed, bed)
  wakes(1n)
  wakes(1n)
  assert.deepEqual([player.bed, player.sleepSays], [undefined, ['start_sleeping', 'stop_sleeping', 'stop_sleeping']])
  data({ key: 'player_flags', value: 2 })
  data({ key: 'player_flags', value: 0 })
  assert.deepEqual([player.bed, player.sleeps], [undefined, 2])
})
