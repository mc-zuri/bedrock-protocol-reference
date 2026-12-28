import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Client } from '../client.ts'
import { ManualClock } from '../clock.ts'
import { FakeConnection } from '../../../test/support/fake-connection.ts'
import type { PhysicsEngine } from '../../physics/types.ts'
import type { Steered } from '../../state/player.ts'

const STILL = { x: 0, y: 0, z: 0 }
/** A boat or a horse at `x`, which was at `from`. */
const at = (x: number, more: Partial<Steered> = {}, from = x): Steered => ({ entityId: 9n, position: { x, y: 1, z: 0 }, velocity: STILL, pitch: 0, yaw: 0, before: { x: from, y: 1, z: 0 }, onGround: true, ...more })
const boat = (x: number, from: number, time = 0, more: Partial<Steered> = {}): Steered => at(x, { paddles: { right: time, left: time / 2 }, ...more }, from)

/** What is said in each tick of what the player steers in it. */
function steering (version: string, ticks: Array<Steered | undefined>): string[] {
  const connection = new FakeConnection(), left = [...ticks]
  const physics: PhysicsEngine = { step ({ player }) { player.steered = left.shift(); return undefined } }
  const client = new Client(connection, version, { clock: new ManualClock(), physics })
  connection.receive('start_game', { entity_id: 1n, runtime_entity_id: 1n, player_gamemode: 'survival', itemstates: [], dimension: 'overworld', player_position: { x: 0.5, y: 110, z: 0.5 } })
  connection.emit('spawn')
  return ticks.map(() => {
    connection.sent.length = 0
    client.step()
    return connection.sent.flatMap(({ name, params }) => name === 'animate' ? [`${params.action_id} ${'boat_rowing_time' in params ? params.boat_rowing_time : ''}`] : name === 'move_entity' ? [`at ${params.position.x}`] : name === 'set_entity_motion' ? ['faster'] : name === 'rider_jump' ? [`leap ${params.jump_strength}`] : []).join(', ')
  })
}

test('a horse says where it has gone, when it has moved or turned enough, and that its speed has changed', () => {
  assert.deepEqual(steering('1.20.50', [at(1), at(1.005, { velocity: { x: 0.005, y: 0, z: 0 } }), at(1.02), at(1.02, { yaw: 90 }), at(1.3, { velocity: { x: 0.3, y: 0, z: 0 } }), at(1.3, { velocity: { x: 0.2, y: 0, z: 0 }, leap: 90 }), undefined, undefined]),
    ['at 1', '', 'at 1.02', 'at 1.02', 'at 1.3, faster', 'leap 90', '', ''])
})

test('what goes slower than a thousandth of a block in a tick is told sooner', () => {
  assert.deepEqual(steering('1.20.50', [at(1), at(1.0009), at(1.0015), at(1.002)]), ['at 1', '', 'at 1.0015', ''])
  // a boat before 1.20.40 by the way that it is about to go
  const rows = 'row_right 0, row_left 0'
  assert.deepEqual(steering('1.20.30', [boat(1, 1), boat(1.0055, 1.005), boat(1.02, 1.0075)]), [`at 1, ${rows}`, `at 1.005, ${rows}`, rows])
  // but not on the ground, where it still falls
  const falls = { velocity: { x: 0, y: -0.0392, z: 0 } }
  assert.deepEqual(steering('1.20.30', [boat(1, 1, 0, falls), boat(1.0055, 1.005, 0, falls)]), [`at 1, ${rows}`, rows])
})

test('all three angles together are told from more than four degrees on', () => {
  assert.deepEqual(steering('1.20.50', [at(1), at(1, { yaw: 1.5 }), at(1, { yaw: 3 }), at(1, { yaw: 179 }), at(1, { yaw: 181 })]), ['at 1', '', 'at 1', 'at 1', 'at 1'])
})

test('a boat says it before it goes until 1.20.30, and then its paddles first', () => {
  assert.deepEqual(steering('1.20.40', [boat(1, 0.5, 4)]), ['row_right 4, row_left 2, at 1'])
  assert.deepEqual(steering('1.20.30', [boat(1, 0.5, 4), undefined]), ['at 0.5, row_right 4, row_left 2', ''])
})

test('where the vehicles go first it is told a tick later, and still goes and rows when its rider gets off', () => {
  assert.deepEqual(steering('1.18.30', [boat(1, 0.5), boat(1.5, 1, 4), undefined, undefined]), ['', 'at 1, row_right 4, row_left 2', 'at 1.5, row_right 4, row_left 2', ''])
  assert.deepEqual(steering('1.18.30', [at(1), at(1.5), undefined]), ['', 'at 1.5', ''])
})

test('before 1.20.40 a boat that stood on land has a speed when its rider gets on, and none a tick later', () => {
  const stood = boat(1, 1, 0, { stood: true, onGround: false }), rows = 'row_right 0, row_left 0'
  assert.deepEqual(steering('1.20.30', [stood, stood, stood]), [`at 1, faster, ${rows}`, `faster, ${rows}`, rows])
  assert.deepEqual(steering('1.18.30', [stood, stood, stood, stood]), ['', `at 1, faster, ${rows}`, `faster, ${rows}`, rows])
  assert.deepEqual(steering('1.20.40', [stood, stood]), [`${rows}, at 1`, rows])
})
