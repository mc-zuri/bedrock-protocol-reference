import assert from 'node:assert/strict'
import { test } from 'node:test'
import { VERSIONS } from '../../src/protocol/versions.ts'
import { versionsFor } from './versions.ts'

test('all versions, or one', () => {
  assert.deepEqual(versionsFor(undefined), VERSIONS)
  assert.deepEqual(versionsFor('1.21.42'), ['1.21.42'])
})
