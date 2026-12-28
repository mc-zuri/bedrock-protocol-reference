import assert from 'node:assert/strict'
import { test } from 'node:test'
import { breakBlock, clickAir, clickBlock, clickEntity, dropItem, releaseItem } from './inventory_transaction.ts'
import { BlockFace } from '../enums.ts'
import type { PacketsOut } from '../packets.ts'
import { Wire } from '../wire.ts'
import { InventoryState } from '../../state/inventory.ts'
import type { ClientState } from '../../state/state.ts'
import { ITEMS, stateOf, type Known } from '../../../test/support/fake.ts'
import { toJson } from '../../../test/support/json.ts'
import { POSITION } from '../../../test/support/receive.ts'

const known = (): Known => ({ player: { selected: 1 }, inventory: new InventoryState([['inventory 1', { name: 'stick', count: 2, metadata: 0, stackId: 5 }]]) })
const use = { position: POSITION, face: BlockFace.Up, at: { x: 0.5, y: 1, z: 0.5 }, block: 77 }
/** As the server reads it. */
const sent = (version: string, make: (state: ClientState) => PacketsOut['inventory_transaction']) => {
  const wire = new Wire(version)
  return JSON.parse(toJson(wire.read(wire.write({ name: 'inventory_transaction', params: make(stateOf(known(), version)) })).params)).transaction
}

test('clickBlock: names the block and has the item in the hand, in each form of the packet', () => {
  for (const version of ['1.16.201', '1.16.210', '1.21.42', '1.26.70']) {
    const { transaction_type: type, transaction_data: data } = sent(version, state => clickBlock(state, use))
    assert.deepEqual([type, data.action_type, data.block_position, data.face, data.hotbar_slot, data.block_runtime_id, data.held_item.network_id], ['item_use', 'click_block', POSITION, 1, 1, 77, ITEMS.stick], version)
  }
})

test('breakBlock', () => {
  const { transaction_data: data } = sent('1.18.0', state => breakBlock(state, { position: POSITION, face: 2 }))
  assert.deepEqual([data.action_type, data.block_position, data.face, data.block_runtime_id], ['break_block', POSITION, 2, 0])
})

test('clickAir and clickEntity', () => {
  const air = sent('1.21.42', clickAir), entity = sent('1.21.42', state => clickEntity(state, 9n))
  assert.deepEqual([air.transaction_type, air.transaction_data.action_type], ['item_use', 'click_air'])
  assert.deepEqual([entity.transaction_type, entity.transaction_data.action_type], ['item_use_on_entity', 'interact'])
})

test('dropItem: what is thrown comes before the slot, from 1.26.30 after it, where each says that it has a window and flags', () => {
  const stick = (count: number) => ({ name: 'stick', count, metadata: 0, stackId: 0 }), slot = ['container', 2, 1], out = ['world_interaction', 0, 1]
  const drops = (version: string) => sent(version, state => dropItem(state, stick(1), { id: -3, changes: [{ place: { container: 'inventory', slot: 1 }, before: stick(2), after: stick(1) }] })).actions as Array<Record<string, unknown> & { old_item: { count?: number }, new_item: { count: number } }>
  const order = (version: string) => drops(version).map(({ source_type: type, old_item: before, new_item: after }) => [type, before.count ?? 0, after.count])
  assert.deepEqual([order('1.21.42'), order('1.26.20'), order('1.26.30')], [[out, slot], [out, slot], [slot, out]])
  assert.deepEqual(drops('1.26.30').map(action => [action['container_presence'], action['flag_presence']]), [[true, true], [true, true]])
})

test('releaseItem has the eyes, in each form of the packet', () => {
  for (const version of ['1.16.201', '1.18.30', '1.26.70']) {
    const { transaction_type: type, transaction_data: data } = sent(version, releaseItem)
    assert.deepEqual([type, data.action_type, data.hotbar_slot, data.held_item.network_id, Object.keys(data.head_pos)], ['item_release', 'release', 1, ITEMS.stick, ['x', 'y', 'z']], version)
  }
})
