import assert from 'node:assert/strict'
import { test } from 'node:test'
import { resultName } from './results.ts'

test('the name of a status, or its number', () => {
  assert.deepEqual([resultName(0), resultName(49), resultName(200)], ['Success', 'FailedToValidateSrcSlot', 'status 200'])
})
