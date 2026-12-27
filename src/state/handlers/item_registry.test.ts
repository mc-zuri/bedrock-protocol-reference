import assert from 'node:assert/strict'
import { test } from 'node:test'
import { compound, root } from '../../protocol/nbt.ts'
import { after } from '../../../test/support/receive.ts'

test('registers network ids and extracts component item tags', () => {
  const tags = { type: 'list', value: { type: 'string', value: ['minecraft:diamond_tier', 'minecraft:is_spear'] } }
  const { globals } = after('item_registry', {
    itemstates: [
      { name: 'minecraft:emerald', runtime_id: 700, nbt: root({}) },
      { name: 'minecraft:diamond_spear', runtime_id: 701, nbt: root({ components: compound({ item_tags: tags as never }) }) }
    ]
  }, {}, '1.21.60')
  assert.equal(globals.items.networkId('emerald'), 700)
  assert.deepEqual([...(globals.itemTags.get('diamond_spear') ?? [])], ['diamond_tier', 'is_spear'])
})
