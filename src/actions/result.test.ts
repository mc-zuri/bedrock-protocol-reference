import assert from 'node:assert/strict'
import { test } from 'node:test'
import { customName, damageOf, tagsOf, withTags, worn } from './result.ts'
import { compound, int, root, string } from '../protocol/nbt.ts'
import { globalsOf } from '../../test/support/fake.ts'
import { sword } from '../../test/support/make.ts'

test('the damage and the name of an item', () => {
  assert.deepEqual([damageOf(sword({ Damage: int(7) })), damageOf(sword())], [7, 0])
  assert.deepEqual([customName(sword({ display: compound({ Name: string('Mine') }) })), customName(sword())], ['Mine', undefined])
})

test('what wears out always has its damage, and no tags are no NBT', () => {
  const { items } = globalsOf('1.21.42'), stick = { name: 'stick', count: 1, metadata: 0, stackId: 0 }
  assert.deepEqual([tagsOf(sword(), items), tagsOf(sword({ Damage: int(7) }), items), tagsOf(stick, items)], [{ Damage: int(0) }, { Damage: int(7) }, {}])
  assert.deepEqual([withTags(sword({ a: int(1) }), {}).nbt, withTags(sword(), { a: int(1) }).nbt], [undefined, root({ a: int(1) })])
  assert.deepEqual([worn(stick, items), worn({ ...stick, name: 'iron_sword' }, items).nbt], [stick, root({ Damage: int(0) })])
})
