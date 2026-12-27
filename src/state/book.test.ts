import assert from 'node:assert/strict'
import { test } from 'node:test'
import { padded, pagesIn } from './book.ts'
import { compounds, root, string } from '../protocol/nbt.ts'

test('a page without a text is empty, and pages are only added', () => {
  const pages = compounds([{ text: string('one') }, { photoname: string('p') }])
  assert.deepEqual(pagesIn({ name: 'writable_book', count: 1, metadata: 0, stackId: 1, nbt: root({ pages }) }), ['one', ''])
  assert.deepEqual([padded(['one'], 3), padded(['one', 'two'], 1)], [['one', '', ''], ['one', 'two']])
})
