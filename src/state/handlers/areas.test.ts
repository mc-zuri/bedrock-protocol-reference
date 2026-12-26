import assert from 'node:assert/strict'
import { test } from 'node:test'
import { areaOf } from './areas.ts'
import { stateOf } from '../../../test/support/fake.ts'
import { windowOf } from '../../../test/support/receive.ts'

test('by name, by number, and the open screen by its id', () => {
  const state = stateOf({ window: windowOf('container') })
  assert.deepEqual((['inventory', 'offhand', 'armor', 'ui', 0, 119, 120, 124, 4, 7, undefined] as const).map(id => areaOf(id, state)),
    ['inventory', 'offhand', 'armor', 'ui', 'inventory', 'offhand', 'armor', 'ui', 'open', undefined, undefined])
  assert.equal(areaOf(4, stateOf()), undefined)
})
