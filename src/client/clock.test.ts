import assert from 'node:assert/strict'
import { test } from 'node:test'
import { ManualClock, RealClock, settled } from './clock.ts'

test('ManualClock: ticks and frames only when told, and listeners can stop', async () => {
  const clock = new ManualClock()
  let ticks = 0
  const frames: number[] = []
  const stopTick = clock.onTick(() => { ticks++ })
  const stopFrame = clock.onFrame(dt => { frames.push(dt) })
  await settled()
  assert.deepEqual([ticks, frames], [0, []])
  await clock.frame(10, 2)
  assert.deepEqual([ticks, clock.now, frames], [0, 0, [10, 10]])
  await clock.tick(3)
  stopTick()
  stopFrame()
  await clock.tick()
  await clock.frame()
  assert.deepEqual([ticks, clock.now, frames.length], [3, 4, 2])
})

test('RealClock: ticks and optionally runs frames by itself', async () => {
  const clock = new RealClock(1, 1)
  await new Promise<void>(resolve => { const stop = clock.onTick(() => { if (clock.now === 3) { stop(); resolve() } }) })
  assert.equal(clock.now, 3)
  let frameCount = 0
  await new Promise<void>(resolve => {
    const stop = clock.onFrame(dt => {
      assert.equal(dt, 1)
      if (++frameCount === 2) { stop(); resolve() }
    })
  })
  assert.equal(frameCount, 2)
})
