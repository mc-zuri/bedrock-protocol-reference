import assert from 'node:assert/strict'
import { test } from 'node:test'
import { joined } from '../../../test/support/fake.ts'
import { applyPacket } from '../../state/handlers/index.ts'

const MOTION = { runtime_entity_id: 1n, velocity: { x: 0, y: 0.4, z: 0 } }

/** The ticks in which the client says what it predicts with. */
function synced (version: string, receive: Array<[tick: number, name: 'set_entity_motion' | 'mob_effect' | 'correct_player_move_prediction' | 'move_player', params: object]>, ticks = 450) {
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
  assert.deepEqual(synced('1.26.51', [[5, 'set_entity_motion', { ...MOTION, tick: 5n }], [50, 'set_entity_motion', { ...MOTION, tick: 50n }]]).said, [206], '200 ticks before that')
  assert.deepEqual(synced('1.21.42', [[5, 'set_entity_motion', { ...MOTION, tick: 5n }]]).said, [])
})

const EFFECT = { runtime_entity_id: 1n, event_id: 'add', effect_id: 1, amplifier: 0, particles: false, duration: 100, tick: 5n }
const teleport = (x: number, mode = 'teleport') => ({ runtime_id: 1n, position: { x, y: 101.62, z: 0.5 }, pitch: 0, yaw: 0, head_yaw: 0, mode, on_ground: true, ridden_runtime_id: 0n, tick: 0n })

test('an effect and a correction count too; a packet without a tick, and an effect that has run out, do not', () => {
  const correction = { prediction_type: 'player', position: { x: 0.5, y: 101.62, z: 0.5 }, delta: { x: 0, y: -0.0784, z: 0 }, on_ground: true, tick: 5n }
  assert.deepEqual(synced('1.26.60', [[5, 'mob_effect', EFFECT]]).said, [200])
  assert.deepEqual(synced('1.26.60', [[5, 'correct_player_move_prediction', correction]]).said, [200])
  assert.deepEqual(synced('1.26.60', [[5, 'set_entity_motion', { ...MOTION, tick: 0n }], [6, 'mob_effect', { ...EFFECT, tick: 0n }]]).said, [])
  assert.deepEqual(synced('1.26.60', [[5, 'mob_effect', { ...EFFECT, event_id: 'remove', duration: 0 }]]).said, [])
})

test('the client does not go back to before a far teleport or a respawn', () => {
  const motion = { ...MOTION, tick: 5n }
  assert.deepEqual(synced('1.26.60', [[7, 'move_player', teleport(50)], [8, 'set_entity_motion', motion]]).said, [])
  assert.deepEqual(synced('1.26.60', [[7, 'move_player', teleport(0.5, 'reset')], [8, 'set_entity_motion', motion]]).said, [])
  assert.deepEqual(synced('1.26.60', [[7, 'move_player', teleport(3)], [8, 'set_entity_motion', motion]]).said, [200])
  assert.deepEqual(synced('1.26.60', [[8, 'set_entity_motion', motion], [8, 'move_player', teleport(50)]]).said, [], 'forgotten before it went back')
  assert.deepEqual(synced('1.26.60', [[8, 'set_entity_motion', motion], [12, 'move_player', teleport(50)]]).said, [200])
})

test('it says how the player was at the end of the tick before: not what the server has said since', () => {
  const { connection, client } = joined('1.26.60')
  client.state.player.metadata = new Map<string, unknown>([['boundingbox_height', 1.5]])
  connection.emit('spawn')
  connection.emit('packet', { data: { name: 'set_entity_motion', params: { ...MOTION, tick: 1n } } })
  while (client.state.player.tick < 200n) client.step()
  client.state.player.metadata.set('boundingbox_height', 0.6)
  client.step()
  const sync = connection.sent.find(({ name }) => name === 'client_movement_prediction_sync')!
  assert.equal((sync.params as unknown as { bounding_box: { height: number } }).bounding_box.height, 1.5)
})

test('what the server changes in the tick of a sync starts the next', () => {
  assert.deepEqual(synced('1.26.60', [[5, 'set_entity_motion', { ...MOTION, tick: 5n }], [200, 'set_entity_motion', { ...MOTION, tick: 199n }]]).said, [200, 400])
})

test('an effect of the vehicle that the player steers counts, and of no other', () => {
  const { client } = joined('1.21.80'), { player } = client.state
  const owes = (entityId: bigint, steers: boolean) => {
    Object.assign(player, { steers, sync: undefined, riding: { entityId: 5n, driver: true, angularVelocity: 0 } })
    applyPacket(client.state, { name: 'mob_effect', params: { ...EFFECT, runtime_entity_id: entityId, event_id: 'remove', effect_id: 2 } } as never)
    return player.sync !== undefined
  }
  assert.deepEqual([owes(5n, true), owes(5n, false), owes(6n, true), player.effects.size], [true, false, false, 0])
})

test('who steers a vehicle when it is due does not say it, and not later', () => {
  const { connection, client } = joined('1.21.70'), said: number[] = []
  connection.emit('spawn')
  for (let tick = 0; tick < 450; tick++) {
    if (tick === 5) connection.emit('packet', { data: { name: 'set_entity_motion', params: { ...MOTION, tick: 5n } } })
    client.state.player.steers = tick > 150 && tick < 250
    connection.sent.length = 0
    client.step()
    if (connection.names().includes('client_movement_prediction_sync')) said.push(tick)
  }
  assert.deepEqual(said, [])
})
