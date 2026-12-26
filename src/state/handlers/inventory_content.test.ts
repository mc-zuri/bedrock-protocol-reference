import assert from 'node:assert/strict'
import { test } from 'node:test'
import { EMPTY, stack } from '../../../test/support/fake.ts'
import { after, slotsOf, windowOf, withDiamond } from '../../../test/support/receive.ts'

test('replaces everything in its window, and nothing else', () => {
  for (const window of ['inventory', 'armor', 'offhand', 'ui'] as const) {
    const { inventory } = after('inventory_content', { window_id: window, input: [EMPTY, stack('stick', 2, 9)] }, withDiamond())
    assert.deepEqual(slotsOf(inventory), { ...(window !== 'inventory' && { 'inventory 3': '1 diamond #4' }), [`${window} 1`]: '2 stick #9' })
  }
})

test('fills the open screen, and is ignored for one that is not open', () => {
  const fill = (id: number) => { const { inventory, screen: { window } } = after('inventory_content', { window_id: id, input: [stack('stick', 2, 9)] }, { window: windowOf('container', false) }); return [slotsOf(inventory), window?.filled] }
  assert.deepEqual([fill(4), fill(7)], [[{ 'open 0': '2 stick #9' }, true], [{}, false]])
})

test('1.16.201 calls the window inventory_id', () => {
  assert.deepEqual(slotsOf(after('inventory_content', { inventory_id: 'inventory', input: [stack('stick', 2, 9)] }).inventory), { 'inventory 0': '2 stick #9' })
})
