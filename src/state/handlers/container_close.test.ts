import assert from 'node:assert/strict'
import { test } from 'node:test'
import { InventoryState } from '../inventory.ts'
import { after, windowOf } from '../../../test/support/receive.ts'

test('forgets what was in the matching screen, ignores mismatched ids, and closes on none/-1', () => {
  const item = { name: 'stick', count: 1, metadata: 0, stackId: 5 }
  const { screen: { window, enchantOptions, offers }, inventory } = after('container_close', { window_id: 4 }, { window: windowOf('furnace'), offers: [{}], inventory: new InventoryState([['open 0', item], ['inventory 0', item]]) })
  assert.deepEqual([window, enchantOptions, offers, [...inventory.slots.keys()]], [undefined, [], [], ['inventory 0']])

  const ignored = after('container_close', { window_id: 9 }, { window: windowOf('furnace') })
  assert.equal(ignored.screen.window?.id, 4)

  const forcedNone = after('container_close', { window_id: 'none' }, { window: windowOf('furnace') })
  assert.equal(forcedNone.screen.window, undefined)
  const forcedMinusOne = after('container_close', { window_id: -1 }, { window: windowOf('furnace') })
  assert.equal(forcedMinusOne.screen.window, undefined)
})
