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

test('the page is told of the credits until they are left', () => {
  const { client, connection } = joined(), shown = () => hudOf(client, () => []).credits
  assert.equal(shown(), false)
  connection.receive('show_credits', { runtime_entity_id: 1n, status: 0 })
  assert.equal(shown(), true)
  client.player.leaveCredits()
  assert.equal(shown(), false)
})

test('effects have the names of Bedrock', () => {
  const { client } = joined()
  for (const id of [11, 27, 99]) client.state.player.effects.set(id, { amplifier: 0, duration: 30 })
  assert.deepEqual(hudOf(client, () => []).effects, [{ name: 'Resistance', level: 1, seconds: 2 }, { name: 'Slow Falling', level: 1, seconds: 2 }, { name: 'Effect 99', level: 1, seconds: 2 }])
})
