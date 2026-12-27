import assert from 'node:assert/strict'
import { test } from 'node:test'
import { flies } from './flying.ts'
import { stateOf } from '../../../test/support/fake.ts'
import { packet } from '../../../test/support/fake-connection.ts'
import type { PacketsIn } from '../packets.ts'

const settings = packet('adventure_settings', {
  flags: { _value: 0x20, world_immutable: false, no_pvp: false, auto_jump: true, allow_flight: false, no_clip: false, world_builder: false, flying: false, muted: false },
  command_permission: 'operator', permission_level: 'operator', custom_stored_permissions: 0, user_id: 1n
}) as PacketsIn['adventure_settings']
const said = (version: string, flag: string, mayFly = true, known: PacketsIn['adventure_settings'] | undefined = settings) => {
  const state = stateOf({ player: { settings: known } }, version)
  state.player.abilities.mayFly = mayFly
  return flies(state, [flag])
}

test('from 1.20.30 the input says that the player flies', () => {
  assert.deepEqual([said('1.20.30', 'start_flying'), said('1.20.10', 'jumping')], [undefined, undefined])
})

test('from 1.19.1 it asks for it', () => {
  const ask = (flying: boolean) => ({ name: 'request_ability', params: { ability: 'flying', value_type: 'bool', bool_value: flying, float_val: 0 } })
  assert.deepEqual([said('1.19.80', 'start_flying'), said('1.19.80', 'stop_flying')], [ask(true), ask(false)])
})

test('before that it gives back what the server has set, with the flight changed', () => {
  const value = (flag: string, mayFly?: boolean) => { const packet = said('1.18.30', flag, mayFly); return packet?.name === 'adventure_settings' && [packet.params.flags._value, packet.params.flags.allow_flight, packet.params.flags.flying] }
  assert.deepEqual([value('start_flying'), value('stop_flying'), value('stop_flying', false)], [[608, true, true], [96, true, false], [32, false, false]])
  assert.equal(flies(stateOf({}, '1.18.30'), ['start_flying']), undefined)
})
