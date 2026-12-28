import assert from 'node:assert/strict'
import { test } from 'node:test'
import { bigWaves, type Ride } from './waves.ts'

const f = Math.fround

/** A boat that stays in place on water, as the game moves it, with big waves in some ticks. */
function floating (big: number[], before: number, ticks = 60): Ride {
  let timer = 1 + before * 0.45, y = f(11.93), vy = 0
  const ride: Ride = { height: y, timer: 1, ticks: [] }
  for (let tick = 100; tick < 100 + ticks; tick++) {
    y = f(y + vy)
    timer += f((big.includes(tick) ? 10 : 1) * 0.05)
    const lift = Math.min(f(f(f(1 - f(y - Math.floor(y))) * f(0.9)) + f(0.1)), 1), wave = f(f(f(Math.sin(timer)) + 1) * f(0.035))
    vy = Math.min(f(f(f(lift - wave) + f(-0.1)) * f(0.15)), f(f(f(f(vy + f(-0.04)) * f(0.98)) * f(0.7)) + f(0.05)))
    ride.ticks.push({ tick, speed: 0, exact: y })
  }
  return ride
}

test('bigWaves: the heights say which waves were big, and how many there were before the ride', () => {
  assert.deepEqual(bigWaves(floating([], 0)), { big: [], length: 60 })
  // one before the ride and one in its first tick come to the same
  const { big, length } = bigWaves(floating([120, 131], 2))
  assert.deepEqual([big.filter(tick => tick <= 100).length, big.filter(tick => tick > 100), length], [2, [120, 131], 60])
})

test('bigWaves: a frame shows the boat on its way to the next tick', () => {
  const ride = floating([120], 0)
  ride.ticks = ride.ticks.map(({ exact, ...tick }, i) => ({ ...tick, shown: (exact! + (ride.ticks[i + 1]?.exact ?? exact!)) / 2 }))
  assert.deepEqual(bigWaves(ride), { big: [120], length: 60 })
})

test('bigWaves: the server can move the boat in the first ticks, and later nothing fits it', () => {
  const led = floating([120], 0)
  led.ticks.slice(0, 5).forEach(tick => { tick.exact! += 0.01 })
  assert.deepEqual(bigWaves(led), { big: [120], length: 60 })
  const lost = floating([], 0)
  lost.ticks[30]!.exact! += 0.01
  assert.equal(bigWaves(lost).length, 30)
})
