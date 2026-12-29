import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Blocks, distanceOf, placeOf, wayOf } from '../web/camera.ts'

const WHOLE = [0, 0, 0, 1, 1, 1], SLAB = [0, 0, 0, 1, 0.5, 1]
/** The section at 0 0 0 with some blocks. */
function blocksAt (...at: Array<[x: number, y: number, z: number, kind: number]>): Blocks {
  const cells = new Uint16Array(4096), blocks = new Blocks()
  for (const [x, y, z, kind] of at) cells[x | z << 4 | y << 8] = kind
  blocks.add({ x: 0, y: 0, z: 0, cells: cells.buffer, boxes: [[1, [WHOLE]], [2, [SLAB]]] })
  return blocks
}
const near = (a: number, b: number) => { assert.ok(Math.abs(a - b) < 1e-3, `${a} is not ${b}`) }

const eyes = { x: 8.5, y: 5.6, z: 8.5 }, south = wayOf({ yaw: 0, pitch: 0 })

test('a look goes south, west, and down', () => {
  near(south.z, 1)
  near(wayOf({ yaw: 90, pitch: 0 }).x, -1)
  near(wayOf({ yaw: 0, pitch: 90 }).y, -1)
})

test('the camera is in the eyes, or 4 blocks behind them', () => {
  assert.equal(distanceOf('first', eyes, south, new Blocks()), 0)
  near(distanceOf('third', eyes, south, new Blocks()), 4)
  near(placeOf(eyes, south, 4).z, 4.5)
})

test('a wall behind the player brings it nearer', () => {
  near(distanceOf('third', eyes, south, blocksAt([8, 5, 6, 1])), 1.35)
  near(distanceOf('third', eyes, south, blocksAt([8, 5, 7, 1])), 0.35)
  // the lowest rays are at 5.5, on top of the slab: under them nothing stops it
  near(distanceOf('third', { ...eyes, y: 5.7 }, south, blocksAt([8, 5, 6, 2])), 4)
  near(distanceOf('third', { ...eyes, y: 5.4 }, south, blocksAt([8, 5, 6, 2])), 1.35)
})

test('it is in the eyes when they are in a block', () => {
  assert.equal(distanceOf('third', eyes, south, blocksAt([8, 5, 8, 1])), 0)
  const blocks = blocksAt([8, 5, 6, 1])
  blocks.add({ x: 0, y: 0, z: 0, boxes: [] })
  near(distanceOf('third', eyes, south, blocks), 4)
})
