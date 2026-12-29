import assert from 'node:assert/strict'
import { test } from 'node:test'
import { after } from '../../../test/support/receive.ts'

test('by its number; one that is not known changes nothing', () => {
  assert.deepEqual([0, 1, 2, 3, 9].map(difficulty => after('set_difficulty', { difficulty }).environment.difficulty), ['peaceful', 'easy', 'normal', 'hard', 'easy'])
})
