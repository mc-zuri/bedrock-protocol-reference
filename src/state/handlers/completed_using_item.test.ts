import assert from 'node:assert/strict'
import { test } from 'node:test'
import { packet } from '../../../test/support/fake-connection.ts'
import { stateOf } from '../../../test/support/fake.ts'
import { completedUsingItem } from './completed_using_item.ts'

test('the server ends the use of what is in the hand', () => {
  const item = { name: 'fishing_rod', count: 1, metadata: 0, stackId: 1 }, state = stateOf({ player: { using: { item, since: 1n } } })
  completedUsingItem(state, packet('completed_using_item', { used_item_id: 1, use_method: 'unknown' }))
  assert.equal(state.player.using, undefined)
})
