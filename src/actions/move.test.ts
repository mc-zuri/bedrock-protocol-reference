import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { ItemLike } from '../protocol/items.ts'
import { CURSOR, own, type Place } from '../state/inventory.ts'
import { make } from '../../test/support/make.ts'

test('move, swap and drop: one action each', () => {
  const items: Array<[Place, ItemLike]> = [[own(1), { name: 'stick', count: 5 }], [own(2), { name: 'diamond', count: 1 }]]
  const { draft } = make('move', { from: own(1), to: CURSOR, count: 2 }, items)
  assert.deepEqual([draft.at(own(1))?.count, draft.at(CURSOR)?.count], [3, 2])
  assert.equal(make('swap', { from: own(1), to: own(2) }, items).draft.at(own(1))?.name, 'diamond')
  assert.deepEqual(make('drop', { from: own(1), randomly: true }, items).draft.actions.map(a => a.type === 'drop' && [a.count, a.randomly]), [[5, true]])
})

test('destroy and putBack', () => {
  assert.deepEqual(make('destroy', { from: own(1), count: 2 }, [[own(1), { name: 'stick', count: 5 }]]).draft.at(own(1))?.count, 3)
  assert.deepEqual(make('putBack', { from: CURSOR }, [[CURSOR, { name: 'stick', count: 5 }]]).result?.count, 5)
})
