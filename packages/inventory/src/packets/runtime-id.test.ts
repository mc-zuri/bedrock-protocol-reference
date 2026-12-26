import assert from 'node:assert/strict'
import { test } from 'node:test'
import { runtimeId } from './runtime-id.ts'
import { contextOf } from '../../test/fake.ts'

test('a smaller number in 1.16.201', () => {
  assert.deepEqual([runtimeId(5n, contextOf('1.16.201')), runtimeId(5n, contextOf('1.16.210'))], [5, 5n])
})
