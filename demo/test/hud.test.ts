import assert from 'node:assert/strict'
import { test } from 'node:test'
import { entityOf, joined } from '../../test/support/fake.ts'
import { hudOf } from '../server/hud.ts'

test('the bars of the bosses are in the HUD, by the names that a player reads', () => {
  const { client } = joined(), { bosses, entities } = client.state, said = () => hudOf(client, () => []).bosses
  assert.deepEqual(said(), [])
  entities.set(5n, entityOf('wither', -7n))
  bosses.set(-8n, { title: 'entity.ender_dragon.name', progress: 0.5, color: 'purple', overlay: 'progress' })
  bosses.set(-7n, { title: '', progress: 1, color: 'pink', overlay: 'notched_6' })
  bosses.set(-6n, { title: 'Raid', progress: 0, color: 'red', overlay: 'notched_10' })
  assert.deepEqual(said(), [
    { name: 'Ender Dragon', progress: 0.5, color: 'purple', parts: 1 },
    { name: 'Wither', progress: 1, color: 'pink', parts: 6 },
    { name: 'Raid', progress: 0, color: 'red', parts: 10 }
  ])
  bosses.clear()
  assert.deepEqual(said(), [])
})
