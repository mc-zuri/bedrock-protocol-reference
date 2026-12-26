import assert from 'node:assert/strict'
import { test } from 'node:test'
import { handlePacket } from './index.ts'
import { createState } from '../state.ts'
import { contextOf, packet } from '../../test/fake.ts'

test('the network ids of the items', () => {
  const context = contextOf('1.21.60')
  handlePacket({ name: 'item_registry', params: packet('item_registry', { itemstates: [{ name: 'minecraft:emerald', runtime_id: 700 }] }) }, createState(), context)
  assert.equal(context.items.networkId('emerald'), 700)
})
