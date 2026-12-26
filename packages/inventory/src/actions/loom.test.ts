import assert from 'node:assert/strict'
import { test } from 'node:test'
import { compoundsIn, int, numberIn, root, type Tagged } from '@bedrock-reference/core/nbt'
import { LOOM } from './slots.ts'
import { make } from '../../test/make.ts'

test('the color of every kind of dye, and the type of the banner', () => {
  const color = (name: string, metadata = 0) => numberIn(compoundsIn(make('applyPattern', { pattern: 'bo' }, [[LOOM.input, { name: 'banner', count: 1 }], [LOOM.dye, { name, metadata, count: 1 }]]).tags['Patterns'])[0]?.['Color'])
  assert.deepEqual([color('red_dye'), color('white_dye'), color('ink_sac'), color('bone_meal'), color('stick')], [1, 15, 0, 15, 0])
  assert.deepEqual([color('dye', 4), color('dye', 18), color('dye', 19), color('dye', 99)], [4, 4, 15, 0])
  const type = (version: string, tags?: Tagged) => make('applyPattern', { pattern: 'bo' }, [[LOOM.input, { name: 'banner', count: 1, ...(tags && { nbt: root(tags) }) }], [LOOM.dye, { name: 'red_dye', count: 1 }]], { version }).tags['Type']
  assert.deepEqual([type('1.21.42'), type('1.20.10'), type('1.20.10', { Type: int(1) }), type('1.21.42', { Type: int(1) })], [int(0), undefined, int(1), int(1)])
})
