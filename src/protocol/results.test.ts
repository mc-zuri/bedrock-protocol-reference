import assert from 'node:assert/strict'
import { test } from 'node:test'
import { ItemStackResult, resultName } from './results.ts'

test('the name of a status, or its number', () => {
  assert.deepEqual([resultName(ItemStackResult.Success), resultName(ItemStackResult.FailedToValidateSrcSlot), resultName(200)], ['Success', 'FailedToValidateSrcSlot', 'status 200'])
})
