import assert from 'node:assert/strict'
import { test } from 'node:test'
import { labelOf, matcher, type MatchOf } from './match.ts'

test('by a name, an expression or a test', () => {
  const log = { name: 'oak_log' }, global = /_log$/g
  const matches = (match: MatchOf<typeof log>) => matcher(match, ({ name }) => name)(log)
  assert.deepEqual(['oak_log', 'minecraft:oak_log', 'oak', /_log$/, /^log/, () => true].map(matches), [true, true, false, true, false, true])
  assert.deepEqual([matches(global), matches(global)], [true, true])
  assert.deepEqual(['stick', /_log$/, () => true].map(labelOf), ['stick', '/_log$/', 'such item'])
})
