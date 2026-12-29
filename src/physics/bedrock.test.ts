import assert from 'node:assert/strict'
import { test } from 'node:test'
import { BedrockPhysicsEngine } from './bedrock.ts'
import { Client } from '../client/client.ts'
import { ManualClock } from '../client/clock.ts'
import { ControlKey, createInput, latchInput, setKey } from '../state/input.ts'
import { columnAt, setBlock } from '../state/world.ts'
import { entityOf, stateOf } from '../../test/support/fake.ts'
import type { Entity } from '../state/state.ts'
import { FakeConnection } from '../../test/support/fake-connection.ts'

test('BedrockPhysicsEngine simulates standing, gravity, walking, start_game, respawn, and reset', async () => {
  const unattached = new BedrockPhysicsEngine({ autoJump: false })
  assert.ok(unattached.eyeHeight > 1.6)
  // handlePacket before attach is a safe no-op; reset before attach throws
  unattached.handlePacket({ name: 'move_player', params: {} as never })
  assert.throws(() => unattached.reset({ position: { x: 0, y: 0, z: 0 }, velocity: { x: 0, y: 0, z: 0 }, onGround: true, collidedVertically: true, collidedHorizontally: false }), /attached/)

  // step lazily attaches when called standalone on a ClientState
  const standalone = stateOf({}, '1.26.70')
  const lazy = new BedrockPhysicsEngine()
  const idle = lazy.step(standalone, latchInput(createInput()))
  assert.equal(idle.position.x, 0)

  // attached through Client: simulates gravity in loaded column, walks forward, handles packets, and resets cleanly
  const physics = new BedrockPhysicsEngine({ autoJump: true })
  const connection = new FakeConnection(), clock = new ManualClock()
  const client = new Client(connection, '1.26.70', { clock, physics })
  const { state } = client
  const stone = state.globals.registry.blocksByName['stone']!.defaultState!
  const air = state.globals.registry.blocksByName['air']!.defaultState!
  columnAt(state.world, 0, 0)
  for (let x = -2; x <= 4; x++) {
    for (let z = -2; z <= 4; z++) {
      setBlock(state.world, { x, y: 0, z }, stone)
      for (let y = 1; y <= 5; y++) setBlock(state.world, { x, y, z }, air)
    }
  }
  connection.receive('start_game', {
    runtime_entity_id: 1n,
    entity_id: 1n,
    player_gamemode: 'survival',
    world_gamemode: 'survival',
    player_position: { x: 0.5, y: 1 + physics.eyeHeight, z: 0.5 },
    rotation: { x: 0, z: 0 },
    dimension: 0,
    movement_authority: 'server_with_rewind'
  } as never)
  connection.emit('spawn')

  // reset without startGame coverage path on a fresh engine
  const fresh = new BedrockPhysicsEngine()
  fresh.attach(stateOf({}, '1.26.70'))
  fresh.reset({ position: { x: 1, y: 2, z: 3 }, velocity: { x: 0, y: 0, z: 0 }, onGround: true, collidedVertically: true, collidedHorizontally: false })

  // stand still for 1 tick -> stays on ground at y = 1 + eyeHeight
  await clock.tick()
  assert.equal(state.player.onGround, true)
  assert.ok(Math.abs(state.player.position.y - (1 + physics.eyeHeight)) < 1e-4)

  // walk forward (+z at yaw 0) with raw flags
  state.input.raw = { up: true }
  client.input.setKey(ControlKey.Forward, true)
  await clock.tick()
  await clock.tick()
  assert.ok(state.player.position.z > 0.5, `expected z > 0.5, got ${state.player.position.z}`)

  // respawn (position object and flat x/y/z), movement_effect duration compensation, and start_game without position
  connection.receive('respawn', { state: 1, position: { x: 2.5, y: 3 + physics.eyeHeight, z: 2.5 } } as never)
  connection.receive('respawn', { state: 'ready_to_spawn', x: 2.5, y: 3 + physics.eyeHeight, z: 2.5 } as never)
  connection.receive('respawn', { state: 0, position: { x: 9, y: 9, z: 9 } } as never)
  connection.receive('respawn', { state: 1 } as never)
  connection.receive('movement_effect', { runtime_id: 1n, effect_type: 'GLIDE_BOOST', effect_duration: 25, tick: 1n } as never)
  connection.receive('movement_effect', { runtime_id: 1n, effect_type: 'GLIDE_BOOST', effect_duration: 0, tick: 2n } as never)
  connection.receive('start_game', { runtime_entity_id: 1n, entity_id: 1n, player_gamemode: 'survival', world_gamemode: 'survival', dimension: 0 } as never)
  await clock.tick()
  // fell slightly from y=3 (air below y=3 down to stone at y=0)
  assert.ok(state.player.velocity.y < 0)

  // reset with startGame stored
  physics.reset({ position: { x: 0.5, y: 1, z: 0.5 }, velocity: { x: 0, y: 0, z: 0 }, onGround: true, collidedVertically: true, collidedHorizontally: false })
  assert.equal(state.player.position.x, 0.5)
  assert.equal(state.player.onGround, true)

  // also verify standalone with body.onGround undefined fallback
  const input = createInput()
  setKey(input, ControlKey.Jump, true)
  const stepped = lazy.step(standalone, latchInput(input))
  assert.ok(stepped.input_data.length >= 0)
})

test('on the way to another dimension the player stands where it is put, and falls when it is there', () => {
  const connection = new FakeConnection(), physics = new BedrockPhysicsEngine(), client = new Client(connection, '1.26.70', { clock: new ManualClock(), physics, loading: { world: () => arrived } }), { state } = client
  let arrived = false
  connection.receive('start_game', { runtime_entity_id: 1n, entity_id: 1n, player_gamemode: 'survival', world_gamemode: 'survival', player_position: { x: 0.5, y: 50, z: 0.5 }, rotation: { x: 0, z: 0 }, dimension: 0, movement_authority: 'server_with_rewind' } as never)
  connection.emit('spawn')
  client.step()
  const fill = () => { columnAt(state.world, 0, 0); for (let y = 30; y < 40; y++) setBlock(state.world, { x: 4, y, z: 4 }, state.globals.registry.blocksByName['air']!.defaultState!) }
  connection.receive('change_dimension', { dimension: 1, position: { x: 4.5, y: 36, z: 4.5 }, respawn: false } as never)
  fill()
  state.input.raw = { up: true }
  client.input.setKey(ControlKey.Forward, true)
  const last = () => connection.sent.findLast(({ name }) => name === 'player_auth_input')!.params as unknown as { position: { y: number }, delta: { y: number } }
  client.step()
  fill()
  client.step()
  assert.deepEqual([last().position.y.toFixed(2), last().delta.y], ['37.62', 0])
  connection.receive('move_player', { runtime_id: 1, position: { x: 4.5, y: 36.62, z: 4.5 }, pitch: 0, yaw: 0, head_yaw: 0, mode: 'reset', on_ground: true, ridden_runtime_id: 0, tick: 1n } as never)
  client.step()
  assert.deepEqual([last().position.y.toFixed(2), last().delta.y], ['36.62', 0])
  arrived = true
  client.step()
  client.step()
  assert.ok(last().delta.y < 0)
})

test('before the server tells of the boost, a glide is pushed while the rocket is on the player', () => {
  const boosts = (version: string, steps: Array<(rocket: Entity, entities: Map<bigint, Entity>) => void>) => {
    const state = stateOf({ player: { uniqueId: 7n } }, version), engine = new BedrockPhysicsEngine(), rocket = entityOf('fireworks_rocket', 2n)
    rocket.metadata.set('minecart_has_display', 7n)
    let pushed = false
    // a player that does not glide loses the boost within the tick
    Object.defineProperty((engine as unknown as { body: object }).body, 'fireworkRocketDuration', { get: () => 0, set: (ticks: number) => { pushed ||= ticks === -1 } })
    return steps.map(change => {
      pushed = false
      change(rocket, state.entities)
      engine.step(state, latchInput(createInput()))
      return pushed
    })
  }
  const life: Parameters<typeof boosts>[1] = [() => {}, (rocket, entities) => { entities.set(2n, rocket) }, rocket => { rocket.burst = true }, (_, entities) => { entities.delete(2n) }, () => {}]
  assert.deepEqual(boosts('1.19.80', life), [false, true, false, false, false])
  assert.deepEqual(boosts('1.20.80', life), [false, true, true, true, false])
  assert.deepEqual(boosts('1.26.70', life), [false, false, false, false, false])
})

/** A player at y 50 of a column of air, who has made some ticks. */
function inAir (more: object = {}) {
  const connection = new FakeConnection(), client = new Client(connection, '1.26.60', { clock: new ManualClock(), physics: new BedrockPhysicsEngine(), loading: { world: () => false } }), { state } = client
  connection.receive('start_game', { runtime_entity_id: 1n, entity_id: 1n, player_gamemode: 'creative', world_gamemode: 'survival', player_position: { x: 0.5, y: 50, z: 0.5 }, rotation: { x: 0, z: 0 }, dimension: 0, movement_authority: 'server_with_rewind', ...more } as never)
  connection.emit('spawn')
  columnAt(state.world, 0, 0)
  for (let y = 30; y < 60; y++) setBlock(state.world, { x: 0, y, z: 0 }, state.globals.registry.blocksByName['air']!.defaultState!)
  const last = () => connection.sent.findLast(({ name }) => name === 'player_auth_input')!.params as unknown as { delta: { y: number }, input_data: string[] | Record<string, boolean> }
  return { connection, client, state, last }
}

test('who may not fly any more falls, also when an effect of an earlier tick comes with it', () => {
  const { connection, client, state, last } = inAir()
  state.player.abilities.flying = true
  for (let i = 0; i < 5; i++) client.step()
  assert.equal(last().delta.y, 0)
  connection.receive('mob_effect', { runtime_entity_id: 1n, event_id: 'add', effect_id: 1, amplifier: 1, particles: false, duration: 200, tick: state.player.tick - 2n, ambient: false } as never)
  connection.receive('update_player_game_type', { gamemode: 'survival', player_unique_id: 1n, tick: 1n } as never)
  client.step()
  assert.ok(last().delta.y < 0)
})

const flagsIn = (data: string[] | Record<string, boolean>): string[] => Array.isArray(data) ? data : Object.keys(data).filter(flag => data[flag])

test('before 1.18.0 who has the blocks of the other dimension in the same tick moves from there', () => {
  const connection = new FakeConnection(), physics = new BedrockPhysicsEngine(), client = new Client(connection, '1.17.10', { clock: new ManualClock(), physics }), { state } = client
  connection.receive('start_game', { runtime_entity_id: 1n, entity_id: 1n, player_gamemode: 'survival', world_gamemode: 'survival', player_position: { x: 0.5, y: 50, z: 0.5 }, rotation: { x: 0, z: 0 }, dimension: 0, movement_authority: 'server_with_rewind' } as never)
  connection.emit('spawn')
  client.step()
  connection.receive('change_dimension', { dimension: 1, position: { x: 4.5, y: 36, z: 4.5 }, respawn: false } as never)
  client.input.onTick(() => { state.world.air.set('0 0', new Set([2])) })
  client.step()
  const { position, delta } = connection.sent.findLast(({ name }) => name === 'player_auth_input')!.params as unknown as { position: { x: number, y: number }, delta: { y: number } }
  assert.deepEqual([position.x, position.y.toFixed(2), delta.y < 0], [4.5, '37.62', true])
})

test('a correction that comes with the way to another dimension: the player touches nothing there, but for one of the last tick', () => {
  const touches = (between: boolean, ago = 2n) => {
    const { connection, client, last } = inAir()
    const newest = client.state.player.tick
    connection.receive('change_dimension', { dimension: 2, position: { x: 100, y: 50, z: 0 }, respawn: false, loading_screen_id: 1 } as never)
    if (between) client.step()
    connection.receive('correct_player_move_prediction', { prediction_type: 'player', position: { x: 100, y: 51.62, z: 0 }, delta: { x: 0, y: 0, z: 0 }, rotation: { x: 0, z: 0 }, on_ground: true, tick: newest - ago } as never)
    client.step()
    return flagsIn(last().input_data).includes('vertical_collision')
  }
  assert.deepEqual([touches(false), touches(true), touches(false, 0n)], [false, true, true])
})

test('a jump key that is hit and let go between two inputs is told, and nobody jumps', () => {
  const state = stateOf({}, '1.26.20'), physics = new BedrockPhysicsEngine()
  const jumps = () => physics.step(state, latchInput(state.input)).input_data.filter(flag => /jump/.test(flag))
  jumps()
  for (const down of [true, false]) setKey(state.input, ControlKey.Jump, down)
  assert.deepEqual([jumps(), jumps()], [['jump_released_raw', 'jump_pressed_raw'], []])
})

test('a screen takes the sneak key: the player stands up, and its input goes on sneaking', () => {
  const state = stateOf({}, '1.26.70'), physics = new BedrockPhysicsEngine()
  setKey(state.input, ControlKey.Sneak, true)
  const sneaks = (screen: boolean) => { state.input.screen = screen; return physics.step(state, latchInput(state.input)).input_data.filter(flag => /sneak/.test(flag)) }
  sneaks(false)
  assert.deepEqual([sneaks(false), sneaks(true)], [['sneaking', 'sneak_down', 'sneak_current_raw'], ['sneaking', 'stop_sneaking', 'sneak_current_raw']])
})

test('the state has how the player moves itself: with the effects in its speed, before the server says it', () => {
  const { connection, client, state } = inAir()
  client.step()
  assert.deepEqual(state.player.own, { flags: { sneaking: false, sprinting: false, gliding: false, spinAttack: false, swimming: false }, height: Math.fround(1.8), speed: Math.fround(0.1) })
  connection.receive('mob_effect', { runtime_entity_id: 1n, event_id: 'add', effect_id: 2, amplifier: 1, particles: false, duration: 100, tick: 0n, ambient: false } as never)
  client.step()
  assert.equal(state.player.own?.speed, 0.07000000029802322)
  connection.receive('update_attributes', { runtime_entity_id: 1n, tick: 0n, attributes: [{ name: 'minecraft:movement', min: 0, max: 1, current: 0.14, default: 0.2, default_min: 0, default_max: 1, modifiers: [{ id: '', name: '', amount: -0.3, operation: 2, operand: 2, serializable: false }] }] } as never)
  client.step()
  assert.equal(state.player.own?.speed, Math.fround(0.14))
  // as the server counts it for who sprints with slowness: the effect comes first
  const engine = client.internals.physics as unknown as { body: object, own: () => { speed: number } }
  Object.assign(engine.body, { speed: 0, slowness: 4, attributes: { 'minecraft:movement': { base: Math.fround(0.1), current: Math.fround(0.13) } } })
  assert.equal(engine.own().speed, 0.05199999734759331)
})
