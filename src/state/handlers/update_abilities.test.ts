import assert from 'node:assert/strict'
import { test } from 'node:test'
import { after } from '../../../test/support/receive.ts'

const NONE = { flying: false, may_fly: false, no_clip: false, instant_build: false }, ALL = { flying: true, may_fly: true, no_clip: true, instant_build: true }
const abilities = (layer: object, id: bigint | number = 10n) =>
  after('update_abilities', { entity_unique_id: id, abilities: [layer] }, { player: { uniqueId: 10n } }).player.abilities

test('the base layer of the player: only what it says it sets', () => {
  const set = abilities({ type: 'base', allowed: ALL, enabled: ALL, fly_speed: 0.1, vertical_fly_speed: 2 }, 10)
  assert.deepEqual(set, { flying: true, mayFly: true, noClip: true, instantBuild: true, flySpeed: 0.1, verticalFlySpeed: 2 })
  const speeds = abilities({ type: 'base', allowed: NONE, enabled: ALL, fly_speed: 0.1, vertical_fly_speed: 2 })
  assert.deepEqual(speeds, { flying: false, mayFly: false, noClip: false, instantBuild: false, flySpeed: 0.1, verticalFlySpeed: 2 })
})

test('nothing of other layers, or of another player', () => {
  const layer = { allowed: ALL, enabled: ALL, fly_speed: 9, vertical_fly_speed: 9 }
  assert.deepEqual([abilities({ type: 'spectator', ...layer }).flying, abilities({ type: 'base', ...layer }, 11n).flying], [false, false])
})
