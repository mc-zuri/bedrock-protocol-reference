import assert from 'node:assert/strict'
import { test } from 'node:test'
import { globalsOf } from '../../test/support/fake.ts'
import type { Item } from '../protocol/items.ts'
import { InventoryState, slotKey, type Place } from '../state/inventory.ts'
import { transfers } from './transfer.ts'

const { items } = globalsOf('1.21.42')
const item = (name: string, count: number, metadata = 0): Item => ({ name, count, metadata, stackId: 1 })
const from = (slot: number): Place => ({ container: 'container', slot }), to = [0, 1, 2].map((slot): Place => ({ container: 'hotbar', slot }))
const into = (has: Array<Item | undefined>, stacks: Item[], count?: number) => {
  const state = new InventoryState(has.flatMap((one, slot) => one ? [[slotKey(to[slot]!), one]] : []))
  return transfers(stacks.map((one, slot) => ({ place: from(slot), item: one })), to, state.at, items, count).map(move => [move.from.slot, move.to.slot, move.count])
}

test('the same item first, then empty slots', () => {
  assert.deepEqual(into([undefined, item('stick', 60)], [item('stick', 10)]), [[0, 1, 4], [0, 0, 6]])
  assert.deepEqual(into([], [item('stick', 40), item('stick', 40)]), [[0, 0, 40], [1, 0, 24], [1, 1, 16]])
  assert.deepEqual(into([item('stick', 1, 1), item('iron_sword', 1)], [item('iron_sword', 1), item('stick', 2)]), [[0, 2, 1]])
})

test('no more than there is room for, and no more than what is asked for', () => {
  const full = item('diamond', 64)
  assert.deepEqual([into([full, full, full], [item('diamond', 5)]), into([], [item('stick', 5), item('stick', 5)], 7), into([], [item('stick', 5)], 0)], [[], [[0, 0, 5], [1, 0, 2]], []])
})
