import assert from 'node:assert/strict'
import { test } from 'node:test'
import { loadingScreens } from './serverbound_loading_screen.ts'
import { versionInfo } from '../version-info.ts'

test('starts and ends from 1.21.20', () => {
  assert.deepEqual([loadingScreens({ version: versionInfo('1.21.20') }), loadingScreens({ version: versionInfo('1.20.80') })], [[{ type: 1 }, { type: 2 }], []])
})
