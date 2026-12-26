import assert from 'node:assert/strict'
import { test } from 'node:test'
import { containerClose } from './container_close.ts'
import { windowOf } from '../../../test/support/receive.ts'

test('the id of the screen, and no type', () => {
  assert.deepEqual(containerClose(windowOf('anvil')), { window_id: 4, window_type: 'none', server: false })
})
