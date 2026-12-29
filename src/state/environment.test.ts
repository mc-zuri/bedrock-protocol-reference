import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createEnvironment, letRun, timeOf } from './environment.ts'

test('a clock goes on between two packets, but not when it is paused or the rule is off', () => {
  const environment = createEnvironment()
  assert.equal(timeOf(environment, 5n), undefined)
  environment.clocks.set('overworld', { time: 1000, at: 100n, paused: false }).set('nether', { time: 7, at: 100n, paused: true })
  assert.deepEqual([timeOf(environment, 206n), timeOf(environment, 206n, 'nether')], [1106, 7])
  letRun(environment, false, 206n)
  assert.deepEqual([timeOf(environment, 300n), timeOf(environment, 300n, 'nether')], [1106, 7])
  letRun(environment, true, 300n)
  assert.equal(timeOf(environment, 310n), 1116)
})
