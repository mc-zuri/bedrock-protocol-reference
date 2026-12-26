import assert from 'node:assert/strict'
import { test } from 'node:test'
import { after } from '../../../test/support/receive.ts'

test('opens a horse', () => {
  assert.deepEqual(after('update_equipment', { window_id: 6, window_type: 'horse', entity_id: 8n }).screen.window, { id: 6, type: 'horse', entityId: 8n, data: {}, filled: false })
})
