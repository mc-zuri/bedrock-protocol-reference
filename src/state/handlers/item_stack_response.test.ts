import assert from 'node:assert/strict'
import { test } from 'node:test'
import { after, slotsOf, withDiamond } from '../../../test/support/receive.ts'

test('is kept by its id for the one who waits, and changes no slot', () => {
  const state = after('item_stack_response', { responses: [{ status: 'ok', request_id: -5, containers: [] }, { status: 49, request_id: -7 }] }, withDiamond())
  assert.deepEqual([...state.requests.responses].map(([id, { status }]) => [id, status]), [[-5, 0], [-7, 49]])
  assert.deepEqual(slotsOf(state.inventory), { 'inventory 3': '1 diamond #4' })
})
