import assert from 'node:assert/strict'
import { test } from 'node:test'
import { playerAuthInput } from './player_auth_input.ts'
import type { Digging, PlayerState } from '../../state/player.ts'
import { stateOf } from '../../../test/support/fake.ts'
import { POSITION } from '../../../test/support/receive.ts'

const input = (version: string, known: Partial<PlayerState> = {}) => playerAuthInput(stateOf({ player: known }, version))

test('what is pressed: a flag each, or a list from 1.26.40', () => {
  const flags = (teleported: boolean) => { const { input_data: data } = input('1.21.42', { teleported }); return !Array.isArray(data) && data && 'handled_teleport' in data && [data.handled_teleport, data.vertical_collision, data.sneaking] }
  assert.deepEqual([flags(true), flags(false)], [[true, true, false], [false, true, false]])
  assert.deepEqual([input('1.26.70').input_data, input('1.26.70', { teleported: true }).input_data], [['block_breaking_delay_enabled', 'vertical_collision'], ['block_breaking_delay_enabled', 'vertical_collision', 'handled_teleport']])
  assert.deepEqual(['1.16.201', '1.16.210'].map(version => { const { input_data: data } = input(version); return data && '_value' in data && data._value }), [0, 0n])
})

test('where the player is and looks: yaw 90 is west', () => {
  const { tick, position, camera_orientation: camera, interact_rotation: rotation } = input('1.21.42', { tick: 7n, position: POSITION, rotation: { pitch: 0, yaw: 90 } })
  assert.deepEqual([tick, position, rotation], [7n, POSITION, { x: 0, z: 90 }])
  assert.deepEqual(Object.values(camera ?? {}).map(n => Math.round(n) + 0), [-1, 0, 0])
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
