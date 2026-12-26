import assert from 'node:assert/strict'
import { test } from 'node:test'
import { compound, compoundIn, compounds, compoundsIn, int, numberIn, root, short, string, stringIn } from './nbt.ts'

test('what is made can be read, and nothing else is', () => {
  assert.deepEqual([numberIn(int(5)), numberIn(short(6)), numberIn(string('5')), numberIn(undefined)], [5, 6, undefined, undefined])
  assert.deepEqual([stringIn(string('a')), stringIn(int(5)), stringIn(undefined)], ['a', undefined, undefined])
  assert.deepEqual([compoundIn(compound({ a: int(1) })), compoundIn(int(5)), compoundIn(undefined)], [{ a: int(1) }, undefined, undefined])
  assert.deepEqual([compoundsIn(compounds([{ a: int(1) }])), compoundsIn(int(5)), compoundsIn(undefined)], [[{ a: int(1) }], [], []])
  assert.deepEqual(root({ a: int(1) }), { type: 'compound', name: '', value: { a: { type: 'int', value: 1 } } })
})
