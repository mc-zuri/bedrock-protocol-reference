import assert from 'node:assert/strict'
import { test } from 'node:test'
import { windowTypeOf } from './window-type.ts'

test('a name, and the inventory as 1.16.201 numbers it', () => {
  assert.deepEqual((['anvil', 255, -1] as const).map(windowTypeOf), ['anvil', 'inventory', 'inventory'])
  assert.throws(() => windowTypeOf(99), /Unknown window type 99/)
})
