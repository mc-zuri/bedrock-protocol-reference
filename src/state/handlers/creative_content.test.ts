import assert from 'node:assert/strict'
import { test } from 'node:test'
import { EMPTY, stack } from '../../../test/support/fake.ts'
import { after } from '../../../test/support/receive.ts'

test('each entry with its id, whatever the version calls it', () => {
  for (const id of ['entry_id', 'runtime_id', 'stack_id']) {
    const { globals: { creative } } = after('creative_content', { items: [{ [id]: 12, item: stack('diamond', 1, 0) }, { [id]: 13, item: EMPTY }, { item: stack('stick', 1, 0) }] })
    assert.deepEqual(creative.map(e => [e.id, e.item.name]), [[12, 'diamond']])
  }
})
