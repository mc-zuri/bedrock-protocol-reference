import assert from 'node:assert/strict'
import { test } from 'node:test'
import { enumOf, findField, schemaOf } from './schema.ts'
import { ItemStackResult, resultName, resultNumber } from './results.ts'

test('the name of a status, or its number', () => {
  assert.deepEqual([resultName(ItemStackResult.Success), resultName(ItemStackResult.FailedToValidateSrcSlot), resultName(200)], ['Success', 'FailedToValidateSrcSlot', 'status 200'])
})

test('the protocol has the same names', () => {
  const names = Object.entries(enumOf(findField(schemaOf('1.26.70').types['ItemStackResponses'], 'status')))
  assert.deepEqual([names.length, names.filter(([number, name]) => resultNumber(name) !== Number(number))], [68, []])
  assert.equal(resultNumber('no_such_name'), 1)
})
