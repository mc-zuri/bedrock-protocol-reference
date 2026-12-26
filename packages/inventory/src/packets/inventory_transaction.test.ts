import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Wire, type PacketsOut } from '@bedrock-reference/core'
import { toJson } from '@bedrock-reference/testing'
import { blockAt, clickBlock, clickAir, clickEntity } from './inventory_transaction.ts'
import { Inventory } from '../inventory.ts'
import { createState, type Context } from '../state.ts'
import { contextOf, ITEMS } from '../../test/fake.ts'
import { POSITION } from '../../test/receive.ts'

const state = createState({ blocks: new Map([['1 2 3', 77]]), selected: 1, inventory: new Inventory([['inventory 1', { name: 'stick', count: 2, metadata: 0, stackId: 5 }]]) })
const use = { position: POSITION, face: 1, at: { x: 0.5, y: 1, z: 0.5 } }
/** As the server reads it. */
const sent = (version: string, make: (context: Context) => PacketsOut['inventory_transaction']) => {
  const wire = new Wire(version)
  return JSON.parse(toJson(wire.read(wire.write({ name: 'inventory_transaction', params: make(contextOf(version)) })).params)).transaction
}

test('clickBlock: names the block and has the item in the hand, in each form of the packet', () => {
  for (const version of ['1.16.201', '1.16.210', '1.21.42', '1.26.70']) {
    const { transaction_type: type, transaction_data: data } = sent(version, context => clickBlock(state, context, use))
    assert.deepEqual([type, data.action_type, data.block_position, data.face, data.hotbar_slot, data.block_runtime_id, data.held_item.network_id], ['item_use', 'click_block', POSITION, 1, 1, 77, ITEMS.stick], version)
  }
  assert.deepEqual([blockAt(state, POSITION), blockAt(state, { x: 0, y: 0, z: 0 })], [77, 0])
})

test('clickAir and clickEntity', () => {
  const air = sent('1.21.42', context => clickAir(state, context)), entity = sent('1.21.42', context => clickEntity(state, context, 9n))
  assert.deepEqual([air.transaction_type, air.transaction_data.action_type], ['item_use', 'click_air'])
  assert.deepEqual([entity.transaction_type, entity.transaction_data.action_type], ['item_use_on_entity', 'interact'])
})
