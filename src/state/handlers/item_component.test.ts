import assert from 'node:assert/strict'
import { test } from 'node:test'
import { compound, root } from '../../protocol/nbt.ts'
import { after } from '../../../test/support/receive.ts'

test('extracts custom item_tags from item_component entries', () => {
  const tagsList = { type: 'list', value: { type: 'string', value: ['minecraft:planks', 'mypack:special'] } }
  const state = after('item_component', {
    entries: [
      { name: 'mypack:wood', nbt: root({ components: compound({ item_tags: tagsList as never }) }) },
      { name: 'mypack:empty', nbt: root({ components: compound({ item_tags: { type: 'list', value: { type: 'string', value: [] } } as never }) }) },
      { name: 'mypack:plain', nbt: root({}) }
    ]
  })
  assert.deepEqual([...(state.globals.itemTags.get('mypack:wood') ?? [])], ['planks', 'mypack:special'])
  assert.equal(state.globals.itemTags.has('mypack:empty'), false)
  assert.equal(state.globals.itemTags.has('mypack:plain'), false)
})
