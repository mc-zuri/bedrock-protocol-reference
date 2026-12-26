import assert from 'node:assert/strict'
import { test } from 'node:test'
import { InventoryState } from '../inventory.ts'
import { after, windowOf } from '../../../test/support/receive.ts'

test('forgets what was in the screen, not what the player has', () => {
  const item = { name: 'stick', count: 1, metadata: 0, stackId: 5 }
  const { screen: { window, enchantOptions }, inventory } = after('container_close', { window_id: 4 }, { window: windowOf('furnace'), inventory: new InventoryState([['open 0', item], ['inventory 0', item]]) })
  assert.deepEqual([window, enchantOptions, [...inventory.slots.keys()]], [undefined, [], ['inventory 0']])
})
