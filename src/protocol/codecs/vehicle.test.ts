import assert from 'node:assert/strict'
import { test } from 'node:test'
import { inByte, moveVehicle } from './vehicle.ts'
import { versionInfo } from '../version-info.ts'

test('an angle goes in a byte, cut off towards 0', () => {
  assert.deepEqual([0, 15, -1.5, 180, 270, -190, 359].map(inByte), [0, 14.0625, 358.59375, 180, 270, 168.75, 0])
})

test('the pitch goes first, by the name of the yaw', () => {
  const where = { position: { x: 1, y: 2, z: 3 }, pitch: 15, yaw: 90, headYaw: 45 }
  const { rotation, flags, runtime_entity_id: id } = moveVehicle({ version: versionInfo('1.16.201') }, 5n, { ...where, onGround: true })
  assert.deepEqual([rotation, flags, id], [{ yaw: 14.0625, pitch: 90, head_yaw: 45 }, 249, 5])
  assert.equal(moveVehicle({ version: versionInfo('1.20.50') }, 5n, { ...where, onGround: false }).flags, 248)
})
