import assert from 'node:assert/strict'
import { test } from 'node:test'
import { entityOf, stateOf } from '../../../test/support/fake.ts'
import { takeItemEntity } from './take_item_entity.ts'

test('who picks it up; one that is not known is left out', () => {
  const state = stateOf()
  state.entities.set(9n, entityOf('item', 90n))
  takeItemEntity(state, { runtime_entity_id: 9n, target: 1 })
  takeItemEntity(state, { runtime_entity_id: 8n, target: 1 })
  assert.deepEqual([...state.entities], [[9n, entityOf('item', 90n, { takenBy: 1n })]])
})
