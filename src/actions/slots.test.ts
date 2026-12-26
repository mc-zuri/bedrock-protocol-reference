import assert from 'node:assert/strict'
import { test } from 'node:test'
import { ANVIL, BREWING, FURNACE, LENT, SMITHING, cellAt, gridOf } from './slots.ts'
import { slotKey } from '../state/inventory.ts'

test('the grid of the inventory and of a crafting table', () => {
  assert.deepEqual([gridOf(undefined), gridOf('inventory'), gridOf('workbench')], [{ first: 28, size: 2 }, { first: 28, size: 2 }, { first: 32, size: 3 }])
})

test('what is put back when a screen closes: the cursor first, no slot twice, and nothing of a block that keeps it', () => {
  const keys = LENT.map(slotKey)
  assert.deepEqual([keys[0], new Set(keys).size, keys.filter(key => !key.startsWith('ui '))], ['ui 0', keys.length, []])
  for (const place of [ANVIL.material, SMITHING.template, cellAt(28), cellAt(40)]) assert.ok(keys.includes(slotKey(place)))
  for (const place of [FURNACE.fuel, BREWING.fuel]) assert.ok(!keys.includes(slotKey(place)))
})
