import assert from 'node:assert/strict'
import { test } from 'node:test'
import { after } from '../../../test/support/receive.ts'

test('the network ids of the items', () => {
  const { globals } = after('item_registry', { itemstates: [{ name: 'minecraft:emerald', runtime_id: 700 }] }, {}, '1.21.60')
  assert.equal(globals.items.networkId('emerald'), 700)
})
