import assert from 'node:assert/strict'
import { test } from 'node:test'
import { SwingSource, swingArm } from './animate.ts'

test('swings the player arm with a swing source', () => {
  assert.deepEqual(swingArm(5n), { action_id: 'swing_arm', runtime_entity_id: 5n, data: 0, has_swing_source: true, swing_source: 'interact', hand: 'main_hand' })
  assert.equal(swingArm(5n, SwingSource.Build).swing_source, 'build')
})
