import assert from 'node:assert/strict'
import { test } from 'node:test'
import { joined } from '../../../test/support/fake.ts'

const MOTION = { runtime_entity_id: 1n, velocity: { x: 0, y: 0.4, z: 0 } }

/** The ticks in which the client says what it predicts with. */
function synced (version: string, receive: Array<[tick: number, name: 'set_entity_motion' | 'mob_effect' | 'correct_player_move_prediction', params: object]>, ticks = 450) {
  const { connection, client } = joined(version), said: number[] = []
  client.state.player.metadata = new Map<string, unknown>([['flags', { _value: 2n }], ['boundingbox_height', 1.5]])
  connection.emit('spawn')
  for (let tick = 0; tick < ticks; tick++) {
    for (const [at, name, params] of receive) if (at === tick) connection.emit('packet', { data: { name, params } })
    connection.sent.length = 0
    client.step()
    if (connection.names().includes('client_movement_prediction_sync')) said.push(tick)
  }
  return { said, connection }
}

test('10 counts of 20 ticks after the server has moved the player, from 1.26.60', () => {
  assert.deepEqual(synced('1.26.60', [[5, 'set_entity_motion', { ...MOTION, tick: 5n }], [50, 'set_entity_motion', { ...MOTION, tick: 50n }]]).said, [200])
  assert.deepEqual(synced('1.26.70', [[5, 'set_entity_motion', { ...MOTION, tick: 5n }]]).said, [203])
  assert.deepEqual(synced('1.26.51', [[5, 'set_entity_motion', { ...MOTION, tick: 5n }]]).said, [])
})

test('an effect and a real correction count too; a packet without a tick, and one of who stands still, do not', () => {
  const effect = { runtime_entity_id: 1n, event_id: 'add', effect_id: 1, amplifier: 0, particles: false, duration: 100 }
  const correction = { prediction_type: 'player', position: { x: 0.5, y: 101.62, z: 0.5 }, delta: { x: 0, y: -0.0784, z: 0 }, on_ground: true, tick: 0n }
  assert.deepEqual(synced('1.26.60', [[5, 'mob_effect', { ...effect, tick: 5n }]]).said, [200])
  assert.deepEqual(synced('1.26.60', [[5, 'correct_player_move_prediction', { ...correction, delta: { x: 0.2, y: 0, z: 0 } }]]).said, [200])
  assert.deepEqual(synced('1.26.60', [[5, 'set_entity_motion', { ...MOTION, tick: 0n }], [6, 'mob_effect', { ...effect, tick: 0n }], [7, 'correct_player_move_prediction', correction]]).said, [])
})
