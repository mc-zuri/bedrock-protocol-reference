import assert from 'node:assert/strict'
import { test } from 'node:test'
import { after, windowOf } from '../../../test/support/receive.ts'

test('of the open screen only', () => {
  assert.deepEqual(after('container_set_data', { window_id: 4, property: 1, value: 30 }, { window: windowOf('furnace') }).screen.window?.data, { 1: 30 })
  assert.deepEqual(after('container_set_data', { window_id: 5, property: 1, value: 30 }, { window: windowOf('furnace') }).screen.window?.data, {})
  assert.equal(after('container_set_data', { window_id: 5, property: 1, value: 30 }).screen.window, undefined)
})
