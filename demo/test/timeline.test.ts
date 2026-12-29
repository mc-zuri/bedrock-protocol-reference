import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Pose } from '../shared/messages.ts'
import { Timeline } from '../web/timeline.ts'

const pose = (tick: number, x = tick): Pose => ({ tick, position: { x, y: 0, z: 0 }, eyes: 1.62, yaw: 0, pitch: 0, sneaking: false, sprinting: false, onGround: true })

test('it moves evenly, 2 ticks behind the newest one', () => {
  const line = new Timeline()
  assert.equal(line.at(0), undefined)
  for (let tick = 1; tick <= 10; tick++) line.push(pose(tick))
  assert.equal(line.at(1000)?.position.x, 8)
  // half a tick later, and with no new tick it goes to the last one and stays
  const x = line.at(1025)!.position.x
  assert.ok(x > 8.4 && x < 8.5, String(x))
  for (let now = 1050; now < 1400; now += 50) line.at(now)
  assert.ok(line.at(1400)!.position.x <= 10)
})

test('who is put elsewhere does not slide there', () => {
  const line = new Timeline()
  line.push(pose(1, 0))
  line.push(pose(2, 0))
  line.push(pose(3, 100))
  line.push(pose(4, 100))
  line.at(0)
  assert.equal(line.at(25)!.position.x, 100)
})

test('another session begins again', () => {
  const line = new Timeline()
  line.push(pose(500))
  line.push(pose(3))
  assert.equal(line.at(0)?.tick, 3)
})
