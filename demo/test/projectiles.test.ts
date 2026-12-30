import assert from 'node:assert/strict'
import { test } from 'node:test'
import { turnOf } from '../web/projectiles.ts'

type Point = [number, number, number]
const RADIANS = Math.PI / 180
const aroundX = ([x, y, z]: Point, by: number): Point => [x, y * Math.cos(by) - z * Math.sin(by), y * Math.sin(by) + z * Math.cos(by)]
const aroundY = ([x, y, z]: Point, by: number): Point => [x * Math.cos(by) + z * Math.sin(by), y, z * Math.cos(by) - x * Math.sin(by)]

test('what flies points where it flies, and mobs are left to their own turn', () => {
  for (const [x, y, z] of [[0, 0.33, 0.95], [-0.83, 0.55, 0], [0.76, -0.13, -0.64]] as const) {
    // as the server says it, measured with real shots
    const far = Math.hypot(x, y, z), said = { yaw: Math.atan2(x, z) / RADIANS, pitch: Math.atan2(y, Math.hypot(x, z)) / RADIANS }
    const isWay = (points: Point) => { assert.ok([x, y, z].every((part, i) => Math.abs(part / far - points[i]!) < 1e-9), `${String(points)} for ${String([x, y, z])}`) }
    const trident = turnOf('thrown_trident', said)!, arrow = turnOf('arrow', said)!
    isWay(aroundY(aroundX([0, 1, 0], trident.x), trident.y))
    // the animation of the arrow turns its bone by the other two
    isWay(aroundY(aroundX(aroundY(aroundX([0, 0, -1], arrow.pitch * RADIANS), arrow.headYaw * RADIANS), arrow.x), arrow.y))
  }
  assert.equal(turnOf('cow', { yaw: 1, pitch: 2 }), undefined)
})
