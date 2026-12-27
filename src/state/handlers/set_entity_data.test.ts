import assert from 'node:assert/strict'
import { test } from 'node:test'
import { after } from '../../../test/support/receive.ts'

test('extracts local player actor flags and boundingbox_height, ignoring other entities', () => {
  const { player } = after('set_entity_data', {
    runtime_entity_id: 2n,
    metadata: [
      { key: 'flags', type: 'long', value: { sneaking: true, sprinting: true, gliding: true, swimming: true, spin_attack: true } },
      { key: 'flags_extended', type: 'long', value: { crawling: true } },
      { key: 'boundingbox_height', type: 'float', value: 1.5 },
      { key: 'nametag', type: 'string', value: 'Steve' },
      { key: 'flags', type: 'long', value: null }
    ],
    tick: 10n
  }, { player: { entityId: 2n } })
  assert.deepEqual(player.flags, { sneaking: true, sprinting: true, gliding: true, swimming: true, spinAttack: true, crawling: true })
  assert.equal(player.boundingBoxHeight, 1.5)

  const other = after('set_entity_data', {
    runtime_entity_id: 9n,
    metadata: [{ key: 'flags', type: 'long', value: { sprinting: true } }, { key: 'boundingbox_height', type: 'float', value: 0.6 }],
    tick: 10n
  }, { player: { entityId: 2n } }).player
  assert.equal(other.flags.sprinting, false)
  assert.equal(other.boundingBoxHeight, undefined)
})
