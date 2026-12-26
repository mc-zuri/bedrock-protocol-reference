import assert from 'node:assert/strict'
import { test } from 'node:test'
import { ManualClock, RealClock, settled } from '../src/clock.ts'

test('ManualClock: ticks only when told, and a listener can stop', async () => {
  const clock = new ManualClock()
  let ticks = 0
  const stop = clock.onTick(() => { ticks++ })
  await settled()
  assert.equal(ticks, 0)
  await clock.tick(3)
  stop()
  await clock.tick()
  assert.deepEqual([ticks, clock.now], [3, 4])
})

test('RealClock: ticks by itself', async () => {
  const clock = new RealClock(1)
  await new Promise<void>(resolve => { const stop = clock.onTick(() => { if (clock.now === 3) { stop(); resolve() } }) })
  assert.equal(clock.now, 3)
})
