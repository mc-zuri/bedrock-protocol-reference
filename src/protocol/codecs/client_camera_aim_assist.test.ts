import assert from 'node:assert/strict'
import { test } from 'node:test'
import { versionInfo } from '../version-info.ts'
import { clearAimAssist } from './client_camera_aim_assist.ts'

test('clears camera aim assist from 1.21.70 on only', () => {
  assert.equal(clearAimAssist({ version: versionInfo('1.21.42') }), undefined)
  assert.deepEqual(clearAimAssist({ version: versionInfo('1.21.70') }), { preset_id: '', action: 'clear', allow_aim_assist: false })
  assert.equal(clearAimAssist({ version: versionInfo('1.21.70') }, true)?.allow_aim_assist, true)
})
