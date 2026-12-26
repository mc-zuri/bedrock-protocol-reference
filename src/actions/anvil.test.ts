import assert from 'node:assert/strict'
import { test } from 'node:test'
import { ANVIL } from './slots.ts'
import type { ItemLike } from '../protocol/items.ts'
import { compound, string } from '../protocol/nbt.ts'
import { make, sword } from '../../test/support/make.ts'

test('before 1.19.50 the request always has the name: a new one, its own or the usual', () => {
  const named = sword({ display: compound({ Name: string('Mine') }) })
  const names = (version: string, item: ItemLike, name?: string) => { const { draft } = make('combineInAnvil', { name }, [[ANVIL.input, item]], { version }); return [draft.names, draft.cause] }
  assert.deepEqual([names('1.19.40', named, 'New'), names('1.19.40', named), names('1.19.40', sword())], [[['New'], 'anvil_text'], [['Mine'], 'anvil_text'], [['Iron Sword'], 'anvil_text']])
  assert.deepEqual([names('1.21.42', named, 'New'), names('1.21.42', named)], [[['New'], 'anvil_text'], [[], undefined]])
})
