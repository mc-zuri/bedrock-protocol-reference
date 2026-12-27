import assert from 'node:assert/strict'
import { test } from 'node:test'
import { after } from '../../../test/support/receive.ts'

test('tracks, updates, clamps, and clears movement effects for the local player only', () => {
  const active = after('movement_effect', { runtime_id: 1n, effect_type: 'GLIDE_BOOST', effect_duration: 25, tick: 10n }, { player: { entityId: 1n } }).player
  assert.equal(active.movementEffects.get('GLIDE_BOOST'), 25)

  const infinite = after('movement_effect', { runtime_id: 1n, effect_type: 'GEYSER_BOOST', effect_duration: -1, tick: 11n }, { player: { entityId: 1n } }).player
  assert.equal(infinite.movementEffects.get('GEYSER_BOOST'), -1)

  // duration 0 or < -1 clamps to 0 and clears the effect
  const seeded = new Map<string | number, number>([['GLIDE_BOOST', 20]])
  const cleared = after('movement_effect', { runtime_id: 1n, effect_type: 'GLIDE_BOOST', effect_duration: -5, tick: 12n }, { player: { entityId: 1n, movementEffects: seeded } }).player
  assert.equal(cleared.movementEffects.has('GLIDE_BOOST'), false)

  // invalid effect type (-1 / 'invalid') and other entities are ignored
  const invalid = after('movement_effect', { runtime_id: 1n, effect_type: 'invalid', effect_duration: 10, tick: 13n }, { player: { entityId: 1n } }).player
  assert.equal(invalid.movementEffects.size, 0)
  const invalidNum = after('movement_effect', { runtime_id: 1n, effect_type: -1, effect_duration: 10, tick: 13n }, { player: { entityId: 1n } }).player
  assert.equal(invalidNum.movementEffects.size, 0)
  const other = after('movement_effect', { runtime_id: 9n, effect_type: 'GLIDE_BOOST', effect_duration: 25, tick: 14n }, { player: { entityId: 1n } }).player
  assert.equal(other.movementEffects.size, 0)
})
