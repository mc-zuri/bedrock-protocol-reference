import assert from 'node:assert/strict'
import { test } from 'node:test'
import { BlockFace } from '../protocol/enums.ts'
import { add, directionOf, faceAlong, middleOf, rotationTo } from './look.ts'

test('the middle of each face', () => {
  assert.deepEqual(Object.values(BlockFace).map(face => { const { x, y, z } = middleOf(face); return [x, y, z] }),
    [[0.5, 0, 0.5], [0.5, 1, 0.5], [0.5, 0.5, 0], [0.5, 0.5, 1], [0, 0.5, 0.5], [1, 0.5, 0.5]])
})

test('the face that a way goes to is that of its longest side', () => {
  for (const face of Object.values(BlockFace)) {
    const { x, y, z } = directionOf(face)
    assert.equal(faceAlong({ x: x * 0.3 + 0.1, y: y * 0.3 - 0.1, z: z * 0.3 + 0.05 }), face)
  }
})

test('where to look: yaw 0 is south, 90 west; pitch 90 is down', () => {
  const eyes = { x: 1, y: 2, z: 3 }
  const look = (x: number, y: number, z: number) => { const { pitch, yaw } = rotationTo(eyes, add(eyes, { x, y, z })); return [Math.round(pitch), Math.round(yaw)].map(n => n + 0) }
  assert.deepEqual([look(0, 0, 1), look(-1, 0, 0), look(0, -1, 1), look(0, -1, 0)], [[0, 0], [0, 90], [45, 0], [90, 0]])
})
