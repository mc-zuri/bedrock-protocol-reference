import assert from 'node:assert/strict'
import { test } from 'node:test'
import { itemStackRequest } from './item_stack_request.ts'
import { own } from '../inventory.ts'
import { make } from '../../test/make.ts'

test('one request, with the id of the draft', () => {
  const { draft } = make('drop', { from: own(0) }, [[own(0), { name: 'stick', count: 5 }]])
  const { requests } = itemStackRequest(draft)
  assert.deepEqual(requests.map(r => [r.request_id, r.actions.map(a => a.type_id)]), [[-1, ['drop']]])
})
