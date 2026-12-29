import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Turns } from './turns.ts'

test('one after the other, also after one that fails; the first one at once', async () => {
  const turns = new Turns(), said: string[] = [], act = (name: string) => async () => { said.push(name); await Promise.resolve(); said.push(`${name} ends`); return name }
  const first = turns.take(act('a')), failed = turns.take(() => Promise.reject(new Error('b fails'))), last = turns.take(act('c'))
  assert.deepEqual(said, ['a'])
  await assert.rejects(failed, /b fails/)
  assert.deepEqual([await first, await last, said], ['a', 'c', ['a', 'a ends', 'c', 'c ends']])
  await Promise.resolve()
  const next = turns.take(act('d'))
  assert.equal(said.at(-1), 'd')
  await next
})
