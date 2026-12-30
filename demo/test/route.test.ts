import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { RouteStep } from '../shared/messages.ts'
import { heights, ROUTE_COLORS, shapesOf } from '../web/route.ts'

const step = (x: number, y: number, move: RouteStep['move'] = 'walk', more: Partial<RouteStep> = {}): RouteStep => ({ x: x + 0.5, y, z: 0.5, move, breaks: [], places: [], opens: [], ...more })

test('a jump goes up as in the game, and a fall only down', () => {
  const up = heights(1, true), down = heights(-3, false)
  assert.ok(Math.abs(Math.max(...up) - 1.2522) < 1e-3)
  assert.deepEqual([up.at(-1), down.at(-1)], [1, -3])
  assert.ok(down.every((height, i) => !i || height < down[i - 1]!))
})

test('the way has the ground, the moves through the air and the blocks that change, each in its colour', () => {
  const block = (x: number) => [{ x, y: 0, z: 0 }]
  const shapes = shapesOf({ complete: true, path: [step(0, 0), step(1, 1, 'jump'), step(2, 1, 'walk', { breaks: block(2), opens: block(3) }), step(5, 1, 'gap'), step(6, -1, 'drop', { places: block(6) }), step(7, -1, 'boat'), step(9, -1, 'boat'), step(10, -1)] })
  const lines = (color: number) => shapes.flatMap(shape => shape.type === 'line' && shape.color === color ? [shape.points] : [])
  assert.equal(lines(ROUTE_COLORS.air).length, 3)
  assert.deepEqual(lines(ROUTE_COLORS.boat).map(points => points.map(({ x }) => x)), [[6.5, 7.5, 9.5]])
  assert.deepEqual(lines(ROUTE_COLORS.walk).at(-1)!.map(({ x }) => x), [9.5, 10.5])
  for (const color of ['breaks', 'places', 'opens'] as const) assert.equal(shapes.filter(shape => shape.type === 'boxgrid' && shape.color === ROUTE_COLORS[color]).length, 1, color)
  for (const color of ['takeOff', 'landing'] as const) assert.equal(shapes.filter(shape => shape.color === ROUTE_COLORS[color]).length, 3, color)
  assert.equal(new Set(shapes.map(({ id }) => id)).size, shapes.length)
  // of less than a block the viewer's grid is nothing
  assert.ok(shapes.every(shape => shape.type !== 'boxgrid' || (['x', 'y', 'z'] as const).every(axis => shape.end[axis] - shape.start[axis] >= 1)))
  // the line in the air begins where the one on the ground ends
  assert.deepEqual(lines(ROUTE_COLORS.walk)[0]!.at(-1), lines(ROUTE_COLORS.air)[0]![0])
  assert.equal(shapesOf({ complete: false, path: [step(0, 0), step(1, 0)] })[0]!.color, ROUTE_COLORS.partial)
  assert.deepEqual(shapesOf({ complete: true, path: [] }), [])
})
