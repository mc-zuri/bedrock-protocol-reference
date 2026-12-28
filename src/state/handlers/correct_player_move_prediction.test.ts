import assert from 'node:assert/strict'
import { test } from 'node:test'
import { POSITION, after } from '../../../test/support/receive.ts'
import type { PlayerState } from '../player.ts'

test('the player is where the server says, updating velocity, ground state, and tick', () => {
  const { position, velocity, onGround, tick, teleported } = after('correct_player_move_prediction', { position: POSITION, delta: { x: 0.1, y: -0.2, z: 0.3 }, on_ground: false, tick: 12n }, { player: { tick: 5n } }).player
  assert.deepEqual([position, velocity, onGround, tick, teleported], [POSITION, { x: 0.1, y: -0.2, z: 0.3 }, false, 12n, false])
  // does not rewind tick backwards when server tick is behind
  const behind = after('correct_player_move_prediction', { position: POSITION, tick: 2n }, { player: { tick: 10n } }).player
  assert.equal(behind.tick, 10n)
  // vehicle prediction updates tick without overwriting player kinematics
  const vehicle = after('correct_player_move_prediction', { prediction_type: 'vehicle', position: POSITION, delta: { x: 1, y: 2, z: 3 }, on_ground: false, tick: 20n }, { player: { tick: 10n } }).player
  assert.deepEqual([vehicle.position, vehicle.onGround, vehicle.tick], [{ x: 0, y: 0, z: 0 }, true, 20n])
  const vehicleNum = after('correct_player_move_prediction', { prediction_type: 1, position: POSITION, tick: 25n }, { player: { tick: 20n } }).player
  assert.deepEqual([vehicleNum.position, vehicleNum.tick], [{ x: 0, y: 0, z: 0 }, 25n])
})

test('a correction that says what the client had after that tick changes nothing', () => {
  const had = { position: POSITION, velocity: { x: 0, y: -0.0784, z: 0 }, onGround: true }
  const said = { position: POSITION, delta: { x: 0, y: -0.0784000015258789, z: 0 }, on_ground: true, tick: 8n }
  const corrected = (more: object, travel?: PlayerState['travel']) => {
    const { position, sync } = after('correct_player_move_prediction', { ...said, ...more }, { player: { tick: 10n, position: { x: 9, y: 9, z: 9 }, past: new Map([[8n, had]]), travel } }).player
    return [position.x === POSITION.x, sync !== undefined]
  }
  assert.deepEqual(corrected({}), [false, false])
  assert.deepEqual(corrected({ tick: undefined }), [true, false], 'of no tick')
  assert.deepEqual(corrected({ tick: 7n }, { screen: undefined, arrived: false, stage: 'new' }), [true, false], 'on the way to another dimension')
  for (const other of [{ on_ground: false }, { position: { ...POSITION, x: 1.01 } }, { delta: { x: 0, y: 0, z: 0 } }, { tick: 7n }]) assert.equal(corrected(other)[1], true, Object.keys(other)[0])
})
