import assert from 'node:assert/strict'
import { test } from 'node:test'
import { after } from '../../../test/support/receive.ts'

test('the server takes the camera and gives it back', () => {
  const turns = (packet: object) => after('camera_instruction', packet).player.cameraTurns
  assert.deepEqual([turns({ instruction_set: { runtime_id: 3 } }), turns({ clear: true }), turns({ fade: {} })], [[true], [false], []])
})
