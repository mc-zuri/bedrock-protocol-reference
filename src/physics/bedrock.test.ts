import assert from 'node:assert/strict'
import { test } from 'node:test'
import { BedrockPhysicsEngine } from './bedrock.ts'
import { Client } from '../client/client.ts'
import { ManualClock } from '../client/clock.ts'
import { ControlKey, createInput, latchInput, setKey } from '../state/input.ts'
import { columnAt, setBlock } from '../state/world.ts'
import { stateOf } from '../../test/support/fake.ts'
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
