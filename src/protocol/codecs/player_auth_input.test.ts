import assert from 'node:assert/strict'
import { test } from 'node:test'
import { playerAuthInput, type AuthInputPhysics } from './player_auth_input.ts'
import type { Digging, PlayerState } from '../../state/player.ts'
import { ControlKey, createInput, latchInput, setKey, setLook } from '../../state/input.ts'
import { stateOf } from '../../../test/support/fake.ts'
import { POSITION } from '../../../test/support/receive.ts'

const input = (version: string, known: Partial<PlayerState> = {}) => playerAuthInput(stateOf({ player: known }, version))

test('what is pressed: a flag each, or a list from 1.26.40 in the order of the bits, gated by schema support', () => {
  const flags = (version: string, teleported: boolean) => {
    const { input_data: data } = input(version, { teleported })
    return !Array.isArray(data) && data && 'handled_teleport' in data && [data.handled_teleport, 'vertical_collision' in data ? data.vertical_collision : undefined, 'block_breaking_delay_enabled' in data ? data.block_breaking_delay_enabled : undefined, data.sneaking]
  }
  assert.deepEqual([flags('1.21.42', true), flags('1.21.42', false)], [[true, true, true, false], [false, true, true, false]])
  assert.deepEqual(flags('1.20.80', false), [false, undefined, undefined, false])
  assert.deepEqual([input('1.26.70').input_data, input('1.26.70', { teleported: true }).input_data], [['block_breaking_delay_enabled', 'vertical_collision'], ['handled_teleport', 'block_breaking_delay_enabled', 'vertical_collision']])
  assert.deepEqual(['1.16.201', '1.16.210'].map(version => { const { input_data: data } = input(version); return data && '_value' in data && data._value }), [0, 0n])
})

test('where the player is and looks: yaw 90 is west', () => {
  const { tick, position, camera_orientation: camera, interact_rotation: rotation } = input('1.21.42', { tick: 7n, position: POSITION, rotation: { pitch: 0, yaw: 90 } })
  assert.deepEqual([tick, position, rotation], [7n, POSITION, { x: 0, z: 90 }])
  assert.deepEqual(Object.values(camera ?? {}).map(n => Math.round(n) + 0), [-1, 0, 0])
})

test('maps latched hardware keys, edges, diagonal move vector, raw flags, and camera overrides', () => {
  const hw = createInput()
  for (const key of [ControlKey.Forward, ControlKey.Back, ControlKey.Left, ControlKey.Right, ControlKey.Jump, ControlKey.Sneak, ControlKey.Sprint]) setKey(hw, key, true)
  hw.raw = { ascend: true, descend: false }
  setLook(hw, { pitch: 15, yaw: 30 })
  hw.camera.headYaw = 45
  hw.camera.interactRotation = { x: 10, z: 20 }
  hw.camera.orientation = { x: 0, y: 1, z: 0 }
  const first = playerAuthInput(stateOf({}, '1.26.70'), { input: latchInput(hw) })
  assert.ok(Array.isArray(first.input_data))
  for (const expected of ['up', 'down', 'left', 'right', 'up_left', 'up_right', 'jumping', 'sneaking', 'sprinting', 'jump_down', 'sneak_down', 'sprint_down', 'ascend']) {
    assert.ok(first.input_data.includes(expected as never), `missing ${expected}`)
  }
  assert.ok(!first.input_data.includes('descend' as never))
  assert.deepEqual([first.head_yaw, first.interact_rotation, first.camera_orientation, first.move_vector], [45, { x: 10, z: 20 }, { x: 0, y: 1, z: 0 }, { x: 0, z: 0 }])

  // diagonal forward+left normalizes move vector length to 1
  const diag = createInput()
  setKey(diag, ControlKey.Forward, true)
  setKey(diag, ControlKey.Left, true)
  const second = playerAuthInput(stateOf({}, '1.26.70'), { input: latchInput(diag) })
  assert.ok(Math.abs(Math.hypot(second.move_vector.x, second.move_vector.z) - 1) < 1e-9)
})

test('uses physics-computed movement fields when provided', () => {
  const physics: AuthInputPhysics = {
    pitch: 5,
    yaw: 10,
    head_yaw: 12,
    position: { x: 1, y: 2, z: 3 },
    delta: { x: 0.1, y: 0, z: 0.2 },
    move_vector: { x: 0, z: 1 },
    analogue_move_vector: { x: 0, z: 1 },
    raw_move_vector: { x: 0, z: 1 },
    camera_orientation: { x: 0, y: 0, z: 1 },
    interact_rotation: { x: 5, z: 10 },
    input_data: ['up', 'vertical_collision', 'nonexistent_flag']
  }
  const out = playerAuthInput(stateOf({}, '1.26.70'), { physics })
  assert.deepEqual([out.position, out.delta, out.head_yaw, out.input_data], [physics.position, physics.delta, 12, ['up', 'vertical_collision']])
  const { vehicle_rotation: turn, predicted_vehicle: vehicle } = playerAuthInput(stateOf({}, '1.26.70'), { physics: { ...physics, vehicle_rotation: { x: 0, z: 90 }, predicted_vehicle: 90n } })
  assert.deepEqual([turn, vehicle, 'predicted_vehicle' in out], [{ x: 0, z: 90 }, 90n, false])
})

test('1.20.60 tells how the vehicle has turned as the look: only the head yaw is the player\'s', () => {
  const said = (version: string) => {
    const { pitch, yaw, head_yaw: headYaw, vehicle_rotation: turn } = playerAuthInput(stateOf({}, version), { physics: { pitch: 30, yaw: 10, head_yaw: 10, position: POSITION, delta: { x: 0, y: 0, z: 0 }, move_vector: { x: 0, z: 0 }, analogue_move_vector: { x: 0, z: 0 }, raw_move_vector: { x: 0, z: 0 }, camera_orientation: { x: 0, y: 0, z: 1 }, interact_rotation: { x: 30, z: 10 }, input_data: [], vehicle_rotation: { x: 15, z: 8 }, predicted_vehicle: 90n } })
    return [pitch, yaw, headYaw, turn !== undefined]
  }
  assert.deepEqual([said('1.20.61').slice(0, 3), said('1.20.71').slice(0, 3)], [[15, 8, 10], [30, 10, 10]])
})

test('it says what the player digs; to a server that leaves it to the client, the end has the item use that breaks the block', () => {
  const said = (version: string, serverBreaks: boolean, stage: Digging['stage']) => {
    const state = stateOf({ player: { digging: { position: POSITION, face: 1, stage } } }, version)
    state.globals.serverBreaks = serverBreaks
    const { block_action: actions, transaction } = playerAuthInput(state)
    return [actions?.map(a => a.action).join(), transaction?.data.action_type]
  }
  assert.deepEqual([said('1.21.42', true, 'end'), said('1.26.70', false, 'end'), said('1.18.0', false, 'go on'), said('1.21.42', true, 'go on')],
    [['continue_break,predict_break', undefined], ['stop_break,crack_break', 'break_block'], ['crack_break', undefined], [undefined, undefined]])
  assert.deepEqual(said('1.16.201', false, 'end'), [undefined, undefined])
})

test('the interaction model is the crosshair until 1.19.40, if the client does not say another', () => {
  assert.deepEqual(['1.19.40', '1.19.50'].map(version => input(version).interaction_model), ['crosshair', 'touch'])
  assert.equal(playerAuthInput(stateOf({}, '1.19.40'), { input: latchInput({ ...createInput(), interactionModel: 'touch' }) }).interaction_model, 'touch')
})
