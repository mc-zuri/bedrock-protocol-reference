import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { PacketsIn } from '../../protocol/packets.ts'
import { stateOf } from '../../../test/support/fake.ts'
import { after } from '../../../test/support/world.ts'
import { levelEvent } from './level_event.ts'

const position = { x: 1, y: 2, z: 3 }

test('a block breaks, faster, and no longer', () => {
  const state = after('level_event', { event: 'block_start_break', position, data: 6553.5 })
  assert.deepEqual([...state.breaking], [['1 2 3', 0.1]])
  after('level_event', { event: 'block_break_speed', position, data: 65535 }, state)
  assert.deepEqual([...state.breaking], [['1 2 3', 1]])
  after('level_event', { event: 'block_stop_break', position, data: 0 }, state)
  assert.equal(state.breaking.size, 0)
})

test('the weather, from 0 to 1', () => {
  const state = stateOf(), { environment } = state
  const weather = (event: string, data: number) => { levelEvent(state, { event, position, data } as PacketsIn['level_event']); return [environment.rain, environment.thunder] }
  assert.deepEqual([weather('start_rain', 65535), weather('start_thunder', 13107), weather('stop_rain', 0), weather('stop_thunder', 0)], [[1, 0], [1, 0.2], [0, 0.2], [0, 0]])
})
