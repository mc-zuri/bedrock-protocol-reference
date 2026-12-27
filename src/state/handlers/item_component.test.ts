import assert from 'node:assert/strict'
import { test } from 'node:test'
import { compound, root } from '../../protocol/nbt.ts'
import { after } from '../../../test/support/receive.ts'

test('extracts custom item_tags and minecraft:tags from item_component entries', () => {
  const tagsList = { type: 'list', value: { type: 'string', value: ['minecraft:planks', 'mypack:special'] } }
  const mcTags = compound({ tags: { type: 'list', value: { type: 'string', value: ['minecraft:is_spear'] } } as never })
  const state = after('item_component', {
    entries: [
      { name: 'mypack:wood', nbt: root({ components: compound({ item_tags: tagsList as never, 'minecraft:tags': mcTags }) }) },
      { name: 'mypack:empty', nbt: root({ components: compound({ item_tags: { type: 'list', value: { type: 'string', value: [] } } as never }) }) },
      { name: 'mypack:plain', nbt: root({}) },
      { name: 'mypack:no_nbt' }
    ]
  })
  assert.deepEqual([...(state.globals.itemTags.get('mypack:wood') ?? [])], ['planks', 'mypack:special', 'is_spear'])
  assert.equal(state.globals.itemTags.has('mypack:empty'), false)
  assert.equal(state.globals.itemTags.has('mypack:plain'), false)
  assert.equal(state.globals.itemTags.has('mypack:no_nbt'), false)
})
