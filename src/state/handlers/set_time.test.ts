import assert from 'node:assert/strict'
import { test } from 'node:test'
import { after } from '../../../test/support/receive.ts'

test('the time of the overworld, in the tick in which it comes', () => {
  assert.deepEqual([...after('set_time', { time: 6000 }, { player: { tick: 12n } }).environment.clocks], [['overworld', { time: 6000, at: 12n, paused: false }]])
})
