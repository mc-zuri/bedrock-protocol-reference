import assert from 'node:assert/strict'
import { test } from 'node:test'
import { textIn } from './form-text.ts'

const words = { apple: 'Apple', page: 'Page %1$s of %2$s', lines: 'One%1Two %2', gone: '%s left with %d, 100%%' }

test('a text is words, or parts that are put together', () => {
  assert.deepEqual(['plain', { text: 'one' }, { rawtext: [{ text: 'one ' }, { rawtext: [{ text: 'two' }] }] }, undefined, null, 5, {}].map(raw => textIn(raw, words)), ['plain', 'one', 'one two', '', '', '', ''])
})

test('a part that is a name is the text of the game, with its values', () => {
  const said = (translate: string, values?: unknown) => textIn({ rawtext: [{ translate, with: values }] }, words)
  assert.deepEqual([said('apple'), said('unknown.name'), said('page', ['1', '2']), said('lines', ['\n', 'x'])], ['Apple', 'unknown.name', 'Page 1 of 2', 'One\nTwo x'])
  assert.equal(said('gone', { rawtext: [{ translate: 'apple' }, { text: '3' }] }), 'Apple left with 3, 100%')
  assert.equal(said('page', ['1']), 'Page 1 of %2$s')
})
