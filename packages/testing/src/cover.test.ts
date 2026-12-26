import assert from 'node:assert/strict'
import { test } from 'node:test'
import { cover } from './cover.ts'

test('cover: the fewest packets with every form, the shorter one of two that are equal', () => {
  const packets = new Map([['aaaa', ['1']], ['bb', ['1', '2']], ['cccc', ['3']], ['cc', ['3']], ['dd', []]])
  assert.deepEqual(cover(packets), ['bb', 'cc'])
  assert.deepEqual(cover(packets, new Set(['1', '2'])), ['cc'])
})
