import assert from 'node:assert/strict'
import { test } from 'node:test'
import { joined } from '../../test/support/fake.ts'

test('how the player is, by the attributes and the metadata', () => {
  const { client: { status, state: { player } } } = joined(), all = () => [status.health, status.absorption, status.food, status.saturation, status.level, status.experience, status.air, status.maxAir, status.isDead, status.effects.size]
  assert.deepEqual([status.position.x, status.position.y.toFixed(3)], [0.5, '100.000'])
  assert.deepEqual(all(), [...Array<undefined>(8).fill(undefined), false, 0])
  for (const [i, name] of ['health', 'absorption', 'player.hunger', 'player.saturation', 'player.level', 'player.experience'].entries()) player.attributes.set(`minecraft:${name}`, i + 1)
  player.metadata.set('air', 290).set('max_airdata_max_air', 300)
  player.dead = 'dead'
  player.effects.set(1, { amplifier: 0, duration: 20 })
  assert.deepEqual(all(), [1, 2, 3, 4, 5, 6, 290, 300, true, 1])
})
