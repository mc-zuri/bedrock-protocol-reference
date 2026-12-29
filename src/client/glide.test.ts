import assert from 'node:assert/strict'
import { test } from 'node:test'
import { foreseeGlide, isEarly, pullUp } from './glide.ts'
import type { EngineBody } from '../physics/prismarine-physics.d.ts'

const body = (rise: number, more: object = {}) => ({ elytraFlying: true, onGround: false, isInWater: false, pitch: -1, vel: { x: 0, y: rise, z: 0 }, control: { jump: true }, ...more }) as unknown as EngineBody

test('it looks no more down when it sinks fast', () => {
  assert.deepEqual([pullUp(-1, -0.4), pullUp(-1, -0.3), pullUp(0.5, -0.4)], [0, -1, 0.5])
})

test('a glide begins at the top of the jump', () => {
  assert.deepEqual([body(0.1), body(-0.1), body(0.1, { onGround: true }), body(0.1, { isInWater: true })].map(isEarly), [true, false, false, false])
  const copy = body(0.1, { elytraFlying: false })
  foreseeGlide(copy, moved => moved)
  assert.equal(copy.control!.jump, false)
})

test('a landing that hurts counts as a wall', () => {
  const lands = (rise: number, more?: object) => foreseeGlide(body(rise, more), copy => Object.assign(copy, { onGround: true })).isCollidedHorizontally
  assert.deepEqual([lands(-0.6), lands(-0.4), lands(-0.6, { elytraFlying: false })], [true, undefined, undefined])
})
