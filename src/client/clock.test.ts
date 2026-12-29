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

test('RealClock: a late tick does not make the next ones late, but a long stop is not made up for', t => {
  let time = 1000
  t.mock.method(performance, 'now', () => time)
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const clock = new RealClock(), pass = (ms: number) => { time += ms; t.mock.timers.tick(ms) }
  const stop = clock.onTick(() => {})
  // a timer that is 12 ms late, as on Windows
  for (let i = 0; i < 100; i++) pass(12.5)
  assert.equal(clock.now, 1250 / 50)
  const before = clock.now
  time += 5000
  for (let i = 0; i < 100; i++) pass(1)
  // 10 of the 100 ticks, and those of the 100 ms
  assert.ok(clock.now - before >= 12 && clock.now - before <= 13, String(clock.now - before))
  stop()
  pass(1000)
  assert.ok(clock.now - before <= 13)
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
