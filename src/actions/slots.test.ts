import assert from 'node:assert/strict'
import { test } from 'node:test'
import { ANVIL, cellAt, gridOf, lentTo, SMITHING, STONECUTTER } from './slots.ts'
import type { WindowType } from '../protocol/packets.ts'
import { slotKey } from '../state/inventory.ts'

test('the grid of the inventory and of a crafting table', () => {
  assert.deepEqual([gridOf(undefined), gridOf('inventory'), gridOf('workbench')], [{ first: 28, size: 2 }, { first: 28, size: 2 }, { first: 32, size: 3 }])
})

test('what is put back when a screen closes: the cursor first, then what that screen does not keep; the grid of the inventory before the cursor', () => {
  const keys = (window?: WindowType) => lentTo(window).map(slotKey)
  assert.deepEqual([keys('container'), keys('brewing_stand'), keys('stonecutter')], [['ui 0'], ['ui 0'], ['ui 0', slotKey(STONECUTTER.input)]])
  assert.deepEqual([keys('anvil'), keys('smithing_table').length], [['ui 0', slotKey(ANVIL.input), slotKey(ANVIL.material)], 1 + Object.keys(SMITHING).length])
  assert.deepEqual([keys(), keys('inventory'), keys('workbench').at(-1), keys('workbench').length], [keys('inventory'), [...[28, 29, 30, 31].map(slot => slotKey(cellAt(slot))), 'ui 0'], slotKey(cellAt(40)), 10])
})
