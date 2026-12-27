import assert from 'node:assert/strict'
import { test } from 'node:test'
import { after } from '../../../test/support/receive.ts'

test('records attribute values for the local player only', () => {
  const packet = { runtime_entity_id: 5n, attributes: [{ name: 'minecraft:movement', current: 0.15 }], tick: 1n }
  assert.equal(after('update_attributes', packet, { player: { entityId: 5n } }).player.attributes.get('minecraft:movement'), 0.15)
  assert.equal(after('update_attributes', { ...packet, runtime_entity_id: 9n }, { player: { entityId: 5n } }).player.attributes.size, 0)
})
