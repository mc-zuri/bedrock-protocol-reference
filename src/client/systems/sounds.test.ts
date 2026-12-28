import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Client } from '../client.ts'
import { ManualClock } from '../clock.ts'
import { FakeConnection } from '../../../test/support/fake-connection.ts'
import type { PhysicsEngine } from '../../physics/types.ts'
import type { PlayerState } from '../../state/player.ts'
import { columnAt } from '../../state/world.ts'

/** The player moves by these steps, one in a tick, over a block at y 100; what is said of each. */
function moving (version: string, moves: Array<Partial<PlayerState>>, block = 'stone', start: Partial<PlayerState> = {}) {
  const connection = new FakeConnection(), clock = new ManualClock(), left = [...moves]
  const physics: PhysicsEngine = { step ({ player }) { Object.assign(player, left.shift()); return undefined } }
  const client = new Client(connection, version, { clock, physics }), { state } = client
  connection.receive('start_game', { entity_id: 1n, runtime_entity_id: 1n, player_gamemode: 'survival', itemstates: [], dimension: 'overworld', player_position: { x: 0.5, y: 110, z: 0.5 } })
  client.step()
  columnAt(state.world, 0, 0)
  const { defaultState } = state.globals.registry.blocksByName[block]!
  connection.receive('update_block', { position: { x: 0, y: 100, z: 0 }, coordinates: { x: 0, y: 100, z: 0 }, block_runtime_id: defaultState, layer: 0 })
  client.step()
  Object.assign(state.player, start)
  connection.emit('spawn')
  connection.sent.length = 0
  for (const _ of moves) client.step()
  return connection.sent.flatMap(({ name, params }) => name === 'level_sound_event' ? [params] : [])
}

const GROUND = { x: 0, y: 100, z: 0 }
const at = (feet: number) => ({ x: 0.5, y: feet + 1.62001, z: 0.5 })
/** From so high above the block to it, after a fall of so many blocks. */
const landing = (fallen: number, block?: string, more: Partial<PlayerState> = {}, version = '1.18.30') => moving(version, [{ position: at(101), onGround: true, landedOn: GROUND }], block, { position: at(101.5), onGround: false, fallen, ...more }).map(({ sound_id: sound }) => sound)

test('it lands, or falls when it hurts, where the tick started', () => {
  const [said] = moving('1.18.30', [{ position: at(101), onGround: true, landedOn: GROUND }], 'stone', { position: at(101.5), onGround: false, fallen: 1 })
  assert.deepEqual([said?.sound_id, said?.position.y.toFixed(3), said?.entity_type], ['Land', '101.500', 'minecraft:player'])
  assert.deepEqual([landing(2.9), landing(3.1), landing(3.1, 'slime')], [['Land'], ['Fall'], ['Land']])
  assert.deepEqual(landing(1, 'stone', {}, '1.16.201'), [35])
  assert.deepEqual(landing(3.1, 'stone', { effects: new Map([[8, { amplifier: 1, duration: 100 }]]) }), ['Land'])
})

test('nothing is said of a fall that something has slowed down, but for scaffolding', () => {
  assert.deepEqual([landing(0), landing(0, 'scaffolding'), landing(1, 'air')], [[], ['Land'], ['Land']])
  assert.deepEqual(landing(1, 'stone', { effects: new Map([[27, { amplifier: 0, duration: 100 }]]) }), [])
  assert.deepEqual(landing(1, 'stone', {}, '1.20.10'), [])
  const sunk = (version: string) => moving(version, [{ position: at(100.2), onGround: true, landedOn: GROUND }], 'bubble_column', { position: at(100.5), onGround: false, fallen: 4 }).map(({ sound_id: sound }) => sound)
  assert.deepEqual([sunk('1.19.30'), sunk('1.19.40')], [['Fall'], []])
})

test('it splashes: until 1.20.0 where it has come to, and then in the tick after', () => {
  const wet = { position: at(100.5), middle: { x: 0.5, y: 101.4, z: 0.5 } }
  const into = [{ ...wet, velocity: { x: 0, y: -0.7, z: 0 } }, {}, { position: at(103) }, wet], start = { position: at(103), onGround: false, velocity: { x: 0, y: -0.5, z: 0 } }
  const loud = (version: string) => moving(version, into, 'water', start).map(({ sound_id: sound, ...said }) => [sound, said.position.y.toFixed(1), 'extra_data' in said && said.extra_data])
  assert.deepEqual(loud('1.18.30'), [['Splash', '101.4', 0.1 * 2 ** 24 | 0], ['Splash', '101.4', 0.14 * 2 ** 24 | 0]])
  assert.deepEqual(loud('1.20.10'), [['Splash', '101.4', 0.14 * 2 ** 24 | 0]])
  assert.deepEqual([loud('1.16.201'), loud('1.20.80')], [[], []])
})

test('the splash is as loud as the push of the water makes it, in the middle of the body', () => {
  const [said] = moving('1.18.30', [{ position: at(100.5), middle: { x: 0.5, y: 101.4, z: 0.5 }, velocity: { x: 0, y: 0, z: 0 }, enters: { x: 0, y: 0, z: 0.014 } }], 'water', { position: { ...at(100.5), y: 110 }, onGround: false })
  assert.deepEqual([said?.position.y, said && 'extra_data' in said && said.extra_data], [101.4, 21008])
})

test('who is in a boat is not in the water', () => {
  const splashes = (type: string) => {
    const connection = new FakeConnection(), client = new Client(connection, '1.18.30', { clock: new ManualClock(), physics: { step: () => undefined } }), { state } = client
    connection.receive('start_game', { entity_id: 1n, runtime_entity_id: 1n, player_gamemode: 'survival', itemstates: [], dimension: 'overworld', player_position: at(100.5) })
    connection.receive('add_entity', { runtime_id: 9n, unique_id: 90n, entity_type: type, position: at(100), velocity: { x: 0, y: 0, z: 0 }, pitch: 0, yaw: 0, head_yaw: 0, attributes: [], metadata: [] })
    connection.receive('set_entity_link', { link: { ridden_entity_id: 90n, rider_entity_id: 1n, type: 1 } })
    client.step()
    columnAt(state.world, 0, 0)
    connection.receive('update_block', { position: { x: 0, y: 100, z: 0 }, coordinates: { x: 0, y: 100, z: 0 }, block_runtime_id: state.globals.registry.blocksByName['water']!.defaultState, layer: 0 })
    connection.emit('spawn')
    for (let i = 0; i < 3; i++) client.step()
    return connection.sent.filter(({ name }) => name === 'level_sound_event').length
  }
  assert.deepEqual([splashes('minecraft:boat'), splashes('minecraft:pig')], [0, 1])
})

test('the sound of a landing names the block that the physics has found under the player', () => {
  const lands = (landedOn: typeof GROUND) => moving('1.18.30', [{ position: at(101), onGround: true, landedOn }], 'stone', { position: at(101.5), onGround: false, fallen: 1 }).map(said => 'extra_data' in said && said.extra_data)
  const [[air], [stone]] = [lands({ ...GROUND, y: 102 }), lands(GROUND)]
  assert.ok(air !== undefined && stone !== undefined && air !== stone)
})

test('it does not splash in a column that the server has not sent', () => {
  const away = { x: 99.5, y: 100.5, z: 0.5 }
  assert.deepEqual(moving('1.18.30', [{ position: away }], 'water', { position: at(103), onGround: false }), [])
})
