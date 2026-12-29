import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { PacketsIn } from '../../protocol/packets.ts'
import { stateOf } from '../../../test/support/fake.ts'
import { syncWorldClocks } from './sync_world_clocks.ts'

test('the clocks have names only after the first packet', () => {
  const state = stateOf({ player: { tick: 3n } }), { clocks } = state.environment
  const sync = (packet: object) => { syncWorldClocks(state, packet as PacketsIn['sync_world_clocks']); return [...clocks].map(([name, { time, at, paused }]) => [name, time, at, paused]) }
  assert.deepEqual(sync({ payload_type: 'sync_state', sync_states: [{ clock_id: 71n, time: 5, paused: false }] }), [['overworld', 5, 3n, false]])
  assert.deepEqual(sync({ payload_type: 'initialize_registry', clocks: [{ id: 71n, name: 'minecraft:overworld', time: 6, paused: false }, { id: 72n, name: 'minecraft:the_end', time: 7, paused: true }] }),
    [['overworld', 6, 3n, false], ['the_end', 7, 3n, true]])
  assert.deepEqual(sync({ payload_type: 'sync_state', sync_states: [{ clock_id: 72n, time: 8, paused: false }] }), [['overworld', 6, 3n, false], ['the_end', 8, 3n, false]])
})
