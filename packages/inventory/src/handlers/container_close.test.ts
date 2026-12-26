import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Inventory } from '../inventory.ts'
import { after, windowOf } from '../../test/receive.ts'

test('forgets what was in the screen, not what the player has', () => {
  const item = { name: 'stick', count: 1, metadata: 0, stackId: 5 }
  const { window, enchantOptions, inventory } = after('container_close', { window_id: 4 }, { window: windowOf('furnace'), inventory: new Inventory([['open 0', item], ['inventory 0', item]]) })
  assert.deepEqual([window, enchantOptions, [...inventory.slots.keys()]], [undefined, [], ['inventory 0']])
})
