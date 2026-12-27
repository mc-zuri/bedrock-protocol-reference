import assert from 'node:assert/strict'
import { test } from 'node:test'
import { after } from '../../../test/support/receive.ts'

test('records toast_request notifications', () => {
  const { toasts } = after('toast_request', { title: 'Quest', message: 'Complete!' }).chat
  assert.deepEqual(toasts, [{ title: 'Quest', message: 'Complete!' }])
})
