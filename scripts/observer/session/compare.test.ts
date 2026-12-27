import assert from 'node:assert/strict'
import { test } from 'node:test'
import { detailOf, flagsOf, inputDifferences, labelOf, packetDifferences, type Sent } from './compare.ts'

const sent = (name: string, bytes = 0, params: unknown = {}): Sent => ({ name, params, bytes: Buffer.from([bytes]) })

test('labelOf: what a packet does', () => {
  assert.equal(labelOf(sent('player_action', 0, { action: 'start_break' })), 'player_action start_break')
  assert.equal(labelOf(sent('interact', 0, { action_id: 'leave_vehicle' })), 'interact leave_vehicle')
  assert.equal(labelOf(sent('inventory_transaction', 0, { transaction: { transaction_type: 'item_use', transaction_data: { action_type: 'click_air' } } })), 'inventory_transaction item_use click_air')
  assert.equal(labelOf(sent('inventory_transaction', 0, { transaction: { transaction_type: 'normal', transaction_data: 'void' } })), 'inventory_transaction normal')
  assert.equal(labelOf(sent('text')), 'text')
})

test('inputDifferences: fields, and flags of both forms', () => {
  assert.deepEqual([...flagsOf({ _value: 3n, up: true, down: false })], ['up'])
  assert.deepEqual(inputDifferences({ tick: 1n, input_data: ['up', 'left'] }, { tick: 1n, input_data: ['up', 'jumping'] }), ['+jumping', '-left'])
  assert.deepEqual(inputDifferences({ delta: { x: 0 } }, { delta: { x: -0 } }), ['delta'])
  assert.deepEqual(inputDifferences({ tick: 1n }, { tick: 1n }), ['the bytes'])
  assert.equal(detailOf({ yaw: 1 }, { yaw: 2 }, ['yaw', 'pitch']), 'yaw: vanilla 1, ours 2')
  assert.equal(detailOf({}, {}, ['+jumping']), '+jumping')
})

test('packetDifferences: each kind once', () => {
  const a = sent('a', 1), b = sent('b', 2)
  assert.deepEqual(packetDifferences([{ tick: 1n, vanilla: [a, b], ours: [a, b] }]), [])
  assert.deepEqual(packetDifferences([{ tick: 1n, vanilla: [a, b], ours: [b, a] }]), ['order of a, b'])
  assert.deepEqual(packetDifferences([{ tick: 1n, vanilla: [a, a], ours: [a] }, { tick: 2n, vanilla: [a], ours: [b] }]), ['missing a', 'extra b'])
  assert.deepEqual(packetDifferences([{ tick: 1n, vanilla: [a], ours: [] }, { tick: 2n, vanilla: [], ours: [a] }]), ['late a'])
  assert.deepEqual(packetDifferences([{ tick: 1n, vanilla: [], ours: [a] }, { tick: 2n, vanilla: [a], ours: [] }]), ['early a'])
  assert.deepEqual(packetDifferences([{ tick: 1n, vanilla: [a], ours: [sent('a', 9)] }]), ['differs a'])
})

test('packetDifferences: what goes with the frames may be 2 ticks away', () => {
  const aim = sent('client_camera_aim_assist', 1), a = sent('a', 2)
  const sentAt = (tick: bigint) => packetDifferences([{ tick: 1n, vanilla: [aim], ours: [] }, { tick, vanilla: [], ours: [aim] }])
  assert.deepEqual([sentAt(3n), sentAt(4n)], [[], ['late client_camera_aim_assist']])
  assert.deepEqual(packetDifferences([{ tick: 1n, vanilla: [aim, a], ours: [a, aim] }]), [])
})
