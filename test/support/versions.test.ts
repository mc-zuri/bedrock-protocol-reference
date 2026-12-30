import assert from 'node:assert/strict'
import { test } from 'node:test'
import { VERSIONS } from '../../src/protocol/versions.ts'
import { versionsFor } from './versions.ts'

test('all versions, or some', () => {
  assert.deepEqual(versionsFor(undefined), VERSIONS)
  assert.deepEqual(versionsFor('1.21.42'), ['1.21.42'])
  assert.deepEqual(versionsFor('1.21.42,1.26.70'), ['1.21.42', '1.26.70'])
})
