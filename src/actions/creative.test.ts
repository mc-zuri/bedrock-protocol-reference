import assert from 'node:assert/strict'
import { test } from 'node:test'
import { make } from '../../test/support/make.ts'

test('an entry that is not there', () => {
  assert.throws(() => make('createItem', { entry: 3 }, []), /no entry 3/)
  const creative = [{ id: 3, item: { name: 'stick', count: 1, metadata: 0, stackId: 0 } }]
  assert.deepEqual([make('createItem', { entry: 3 }, [], { creative }).result?.count, make('createItem', { entry: 3, count: 9 }, [], { creative }).result?.count], [1, 9])
})
