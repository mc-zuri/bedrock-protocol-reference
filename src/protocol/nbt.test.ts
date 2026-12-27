import assert from 'node:assert/strict'
import { test } from 'node:test'
import { compound, compoundIn, compounds, compoundsIn, enchantmentIn, int, numberIn, root, short, string, stringIn } from './nbt.ts'

test('what is made can be read, and nothing else is', () => {
  assert.deepEqual([numberIn(int(5)), numberIn(short(6)), numberIn(string('5')), numberIn(undefined)], [5, 6, undefined, undefined])
  assert.deepEqual([stringIn(string('a')), stringIn(int(5)), stringIn(undefined)], ['a', undefined, undefined])
  assert.deepEqual([compoundIn(compound({ a: int(1) })), compoundIn(int(5)), compoundIn(undefined)], [{ a: int(1) }, undefined, undefined])
  assert.deepEqual([compoundsIn(compounds([{ a: int(1) }])), compoundsIn(int(5)), compoundsIn(undefined)], [[{ a: int(1) }], [], []])
  assert.deepEqual(root({ a: int(1) }), { type: 'compound', name: '', value: { a: { type: 'int', value: 1 } } })
})

test('the level of an enchantment', () => {
  const boots = root({ ench: compounds([{ id: short(7), lvl: short(3) }, { id: short(8) }]) })
  assert.deepEqual([enchantmentIn(boots, 7), enchantmentIn(boots, 8), enchantmentIn(boots, 9), enchantmentIn(undefined, 7)], [3, 0, 0, 0])
})
