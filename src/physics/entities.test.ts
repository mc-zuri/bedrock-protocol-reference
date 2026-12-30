import assert from 'node:assert/strict'
import { test } from 'node:test'
import { BedrockPhysicsEngine } from './bedrock.ts'
import { Client } from '../client/client.ts'
import { ManualClock } from '../client/clock.ts'
import { eyesOf } from '../client/crosshair.ts'
import { compounds, root, short } from '../protocol/nbt.ts'
import type { Vec3 } from '../protocol/packets.ts'
import type { Item } from '../protocol/items.ts'
import { ControlKey } from '../state/input.ts'
import { columnAt, setBlock } from '../state/world.ts'
import { FakeConnection } from '../../test/support/fake-connection.ts'

const EYES = 1.6200100183486938
const STILL = { x: 0, y: 0, z: 0 }

/** A player (runtime id 1, unique id 10) at 0.5 1 0.5 on a floor of stone, whose top is at 1. */
async function onFloor (version = '1.26.70', drawsFrames = true) {
  const physics = new BedrockPhysicsEngine({ drawsFrames }), connection = new FakeConnection(), clock = new ManualClock()
  const client = new Client(connection, version, { clock, physics }), { state } = client, { blocksByName: blocks } = state.globals.registry
  columnAt(state.world, 0, 0)
  for (let x = 0; x < 16; x++) for (let z = 0; z < 16; z++) for (let y = 0; y < 8; y++) setBlock(state.world, { x, y, z }, blocks[y ? 'air' : 'stone']!.defaultState!)
  connection.receive('start_game', { runtime_entity_id: 1n, entity_id: 10n, player_gamemode: 'survival', world_gamemode: 'survival', player_position: { x: 0.5, y: 1 + EYES, z: 0.5 }, rotation: { x: 0, z: 0 }, dimension: 0, movement_authority: 'server_with_rewind' })
  connection.emit('spawn')
  await clock.tick()
  const add = (type: string, position: Vec3, flags: object = {}, more: object = {}) => {
    connection.receive('add_entity', {
      runtime_id: 9n, unique_id: 90n, entity_type: `minecraft:${type}`, position, velocity: STILL, pitch: 0, yaw: 0, head_yaw: 0,
      attributes: [{ name: 'minecraft:movement', min: 0, value: 0.25, max: 1 }, { name: 'minecraft:horse.jump_strength', min: 0, value: 0.7, max: 1 }], metadata: [{ key: 'flags', type: 'long', value: flags }], ...more
    })
  }
  const move = (position: Vec3, more: object = {}) => { connection.receive('move_entity', { runtime_entity_id: 9n, flags: 1, position, rotation: { pitch: 0, yaw: 0, head_yaw: 0 }, ...more }) }
  const link = (type: number) => { connection.receive('set_entity_link', { link: { ridden_entity_id: 90n, rider_entity_id: 10n, type } }) }
  const ticks = async (count: number) => { for (let i = 0; i < count; i++) await clock.tick() }
  const said = () => connection.sent.flatMap(({ name, params }) => name === 'player_auth_input' ? [params] : []).at(-1)!
  const { player } = state
  return { physics, connection, client, state, player, add, move, link, ticks, said }
}
const near = (a: number, b: number) => { assert.ok(Math.abs(a - b) < 1e-3, `${a} is not ${b}`) }

test('a rider goes where the server moves the entity, in three steps', async () => {
  const { player, add, move, link, ticks } = await onFloor()
  add('pig', { x: 4, y: 1, z: 4 })
  player.seat = { x: 0, y: 2, z: 0 }
  link(2)
  await ticks(1)
  near(player.position.x, 4)
  near(player.position.y, 3)
  move({ x: 7, y: 1, z: 4 })
  const xs: number[] = []
  for (let i = 0; i < 5; i++) { await ticks(1); xs.push(Math.round(player.position.x * 100) / 100) }
  assert.deepEqual([xs.at(-1), xs.every((x, i) => i === 0 || x >= xs[i - 1]!), xs.some(x => x > 4 && x < 7)], [7, true, true], xs.join())
})

test('on 1.16.201 it goes a third of the way in each tick, from the one after the move', async () => {
  const { player, add, move, link, ticks } = await onFloor('1.16.201')
  add('pig', { x: 4, y: 1, z: 4 })
  player.seat = { x: 0, y: 2, z: 0 }
  link(2)
  await ticks(2)
  move({ x: 7, y: 1, z: 4 })
  const xs: number[] = []
  for (let i = 0; i < 5; i++) { await ticks(1); xs.push(Math.round(player.position.x * 100) / 100) }
  assert.deepEqual(xs, [4, 5, 6, 7, 7])
})

test('on 1.16.201 who gets off goes up and a bit to where it looks, and stands on a boat that the server moves', async () => {
  const leaves = async (type: string, position: Vec3, seat: number) => {
    const { client, connection, state, player, add, move, link, ticks } = await onFloor('1.16.201'), stone = state.globals.registry.blocksByName['stone']!.defaultState!
    for (let x = 0; x < 16; x++) for (let z = 0; z < 16; z++) setBlock(state.world, { x, y: 3, z }, stone)
    add(type, position)
    player.seat = { x: 0, y: seat, z: 0 }
    link(1)
    client.input.look(30.028, -90)
    await ticks(3)
    client.input.setKey(ControlKey.Sneak, true)
    await ticks(1)
    const { position: at } = connection.sent.flatMap(({ name, params }) => name === 'interact' && params.action_id === 'leave_vehicle' ? [params] : []).at(-1)!
    link(0)
    move({ ...position, y: position.y + 0.1 })
    await ticks(1)
    return [at!.x - position.x, at!.y - position.y, player.position.y - EYES - position.y] as const
  }
  // as the vanilla client did
  const boat = await leaves('boat', { x: 2.7, y: 4.375, z: 0.7 }, 1.0200101), cart = await leaves('minecart', { x: 2.5, y: 4.5, z: 0.5 }, 1.0200101), horse = await leaves('pig', { x: 2.5, y: 4, z: 0.5 }, 2.3200102)
  near(boat[0], 0.241297)
  near(boat[1], 1.5817)
  near(boat[2], 0.18)
  near(cart[0], 0.236212)
  near(cart[1], 1.582468)
  near(horse[0], 0.208097)
  near(horse[1], 2.58641)
  const falls = await leaves('boat', { x: 2.7, y: 7, z: 0.7 }, 1.0200101)
  assert.ok(falls[1] < 1.55, String(falls[1]))
})

test('before 1.26.60 it plays the moves late, and gets there too', async () => {
  const { player, connection, add, move, link, ticks } = await onFloor('1.21.42')
  add('pig', { x: 4, y: 1, z: 4 })
  player.seat = { x: 0, y: 2, z: 0 }
  link(2)
  await ticks(4)
  near(player.position.x, 4)
  connection.receive('set_entity_motion', { runtime_entity_id: 9n, velocity: STILL, tick: 0n })
  connection.receive('motion_prediction_hints', { entity_runtime_id: 9n, velocity: STILL, on_ground: true })
  for (let i = 0; i < 12; i++) { move({ x: Math.min(4 + i, 7), y: 1, z: 4 }); await ticks(1) }
  await ticks(12)
  near(player.position.x, 7)
})

test('the seat turns with the entity only when frames are drawn', async () => {
  const seatIn = async (drawsFrames: boolean) => {
    const { player, add, link, ticks } = await onFloor('1.26.70', drawsFrames)
    add('pig', { x: 4, y: 1, z: 4 }, {}, { yaw: 90 })
    player.seat = { x: 0, y: 1, z: 1 }
    link(2)
    await ticks(1)
    return [Math.round(player.position.x), Math.round(player.position.z)]
  }
  assert.deepEqual([await seatIn(true), await seatIn(false)], [[3, 4], [4, 5]])
})

test('who gets off a boat that no frame has shown does so from a seat that has not turned', async () => {
  const leaves = async (drawsFrames: boolean) => {
    const { player, client, add, link, ticks } = await onFloor('1.26.20', drawsFrames)
    add('chest_boat', { x: 4.5, y: 1.375, z: 4.5 }, {}, { yaw: 90 })
    player.seat = { x: 0.2, y: 1, z: 0 }
    link(1)
    await ticks(2)
    client.state.input.dismount = true
    await ticks(1)
    return Math.round((player.position.x % 1) * 10) / 10
  }
  assert.notEqual(await leaves(true), await leaves(false))
  assert.equal(await leaves(false), 0.7)
})

test('it turns as the server says: by less than a full turn', async () => {
  const { player, add, move, link, ticks } = await onFloor()
  add('pig', { x: 4, y: 1, z: 4 })
  player.seat = { x: 0, y: 1, z: 1 }
  link(2)
  const seats: number[][] = []
  for (const yaw of [270, -270, 90]) {
    move({ x: 4, y: 1, z: 4 }, { rotation: { yaw: 0, pitch: yaw, head_yaw: yaw } })
    await ticks(6)
    seats.push([Math.round(player.position.x), Math.round(player.position.z)])
  }
  assert.deepEqual(seats, [[5, 4], [3, 4], [3, 4]])
})

test('a tame horse with a saddle is steered, and one without is not', async () => {
  const steered = async (flags: object) => {
    const { add, link, ticks, said } = await onFloor()
    add('horse', { x: 4, y: 1, z: 4 }, flags)
    link(1)
    await ticks(2)
    return said().predicted_vehicle
  }
  assert.deepEqual([await steered({ tamed: true, saddled: true }), await steered({ tamed: true }), await steered({})], [90n, undefined, undefined])
})

test('a horse whose speed the server changes in the ride goes by the new one', async () => {
  const { connection, state, player, add, link, ticks } = await onFloor()
  const speed = (current: number) => { connection.receive('update_attributes', { runtime_entity_id: 9n, attributes: [{ name: 'minecraft:movement', min: 0, max: 1, current, default: 0.25, modifiers: [] }], tick: 0n }) }
  add('horse', { x: 4, y: 1, z: 4 }, { tamed: true, saddled: true })
  speed(0)
  link(1)
  state.input.held.forward = true
  await ticks(5)
  const { z } = player.position
  await ticks(3)
  near(player.position.z, z)
  speed(0.25)
  await ticks(5)
  assert.ok(player.position.z > z + 0.3, `${player.position.z} is not far from ${z}`)
})

test('which versions let the client move a boat, and never a minecart', async () => {
  const steered = async (version: string, type: string) => {
    const { add, link, ticks, said } = await onFloor(version)
    add(type, { x: 4, y: 1.375, z: 4 })
    link(1)
    await ticks(2)
    return said().predicted_vehicle !== undefined
  }
  const boats: boolean[] = []
  for (const version of ['1.20.50', '1.20.80', '1.21.124', '1.21.130', '1.26.0', '1.26.10', '1.26.70']) boats.push(await steered(version, 'boat'))
  assert.deepEqual(boats, [false, true, true, false, false, true, true])
  assert.deepEqual([await steered('1.21.124', 'minecart'), await steered('1.26.70', 'minecart')], [false, false])
})

test('who takes the reins starts where the boat is shown, and until 1.21.124 where it was going', async () => {
  const startsAt = async (version: string) => {
    const { player, add, move, link, ticks } = await onFloor(version)
    add('boat', { x: 4, y: 1.375, z: 4 })
    await ticks(2)
    for (let i = 1; i <= 6; i++) { move({ x: 4 + i, y: 1.375, z: 4 }); await ticks(1) }
    link(1)
    await ticks(1)
    return player.position.x
  }
  const shown = await startsAt('1.26.10'), going = await startsAt('1.21.124')
  assert.ok(going > shown + 0.1, `${going} is not ahead of ${shown}`)
})

test('a horse that rears takes its rider up and back', async () => {
  const { player, connection, add, link, ticks } = await onFloor()
  add('horse', { x: 4, y: 1, z: 4 }, { rearing: true })
  player.seat = { x: 0, y: 2, z: 0 }
  link(2)
  await ticks(20)
  assert.ok(player.position.y > 3.1 && player.position.z < 3.5, JSON.stringify(player.position))
  connection.receive('set_entity_data', { runtime_entity_id: 9n, metadata: [{ key: 'flags', type: 'long', value: {} }] })
  await ticks(30)
  near(player.position.y, 3)
})

test('a rider is moved back from where the horse that rears looks', async () => {
  const { player, add, link, ticks } = await onFloor()
  add('horse', { x: 4, y: 1, z: 4 }, { rearing: true }, { yaw: -90 })
  player.seat = { x: 0, y: 2, z: 0 }
  link(2)
  await ticks(20)
  near(player.position.x, 3.3)
  near(player.position.z, 4)
})

test('a rider turns with the entity as it is shown, not as the server last said', async () => {
  const { player, add, move, link, ticks } = await onFloor()
  add('pig', { x: 4, y: 1, z: 4 })
  player.seat = { x: 0, y: 1, z: 1 }
  link(1)
  await ticks(4)
  move({ x: 4, y: 1, z: 4 }, { rotation: { yaw: 0, pitch: 90, head_yaw: 90 } })
  await ticks(2)
  assert.ok(player.position.x > 3.1 && player.position.x < 3.95, JSON.stringify(player.position))
  await ticks(20)
  near(player.position.x, 3)
})

test('a rider turns only as far as the last frame showed the entity, and not without a frame', async () => {
  const { physics, player, add, move, link, ticks } = await onFloor()
  add('pig', { x: 4, y: 1, z: 4 })
  player.seat = { x: 0, y: 1, z: 1 }
  link(1)
  await ticks(4)
  const seats: number[] = []
  const turns = async (yaw: number, frames: Array<number | undefined>) => {
    move({ x: 4, y: 1, z: 4 }, { rotation: { yaw: 0, pitch: yaw, head_yaw: yaw } })
    physics.frames = frames
    await ticks(frames.length)
    seats.push(Math.round((4 - player.position.x) * 100) / 100)
  }
  await turns(90, [1, 0.5])
  await turns(90, [undefined, undefined])
  await turns(90, [1, 1, 1, 1, 1])
  // the short way from 170 to -170, which are 168.75 and -168.75 on the wire
  await turns(170, [1, 1, 1, 1, 1])
  await turns(-170, [1, 1, 1, 1, 1])
  assert.deepEqual(seats, [0.26, 0.26, 1, 0.2, -0.2])
})

test('who rides a happy ghast only asks to get off, and then stands on it', async () => {
  const { connection, player, add, link, ticks, client } = await onFloor()
  add('happy_ghast', { x: 8, y: 1, z: 8 }, {}, { metadata: [
    { key: 'flags_extended', type: 'long', value: { does_server_auth_only_dismount: true, collidable: true } },
    { key: 'boundingbox_width', type: 'float', value: 4 }, { key: 'boundingbox_height', type: 'float', value: 4 }
  ] })
  player.seat = { x: 0, y: 7, z: 1.7 }
  link(2)
  await ticks(2)
  const seat = { ...player.position }
  client.state.input.dismount = true
  await ticks(3)
  assert.deepEqual([player.position, player.riding?.entityId], [seat, 9n])
  assert.deepEqual(connection.sent.flatMap(({ name, params }) => name === 'interact' && params.action_id === 'leave_vehicle' ? [params.position] : []), [seat])
  link(0)
  await ticks(20)
  assert.equal(player.riding, undefined)
  near(player.position.y, 5 + EYES)
})

test('a boat that its rider leaves goes where the server moves it', async () => {
  const { physics, client, add, move, link, ticks } = await onFloor()
  add('boat', { x: 4, y: 1.375, z: 4 })
  move({ x: 7, y: 1.375, z: 4 })
  link(1)
  await ticks(3)
  client.state.input.dismount = true
  await ticks(1)
  move({ x: 9, y: 1.375, z: 4 })
  await ticks(4)
  near(physics.shownAt(9n)!.x, 9)
})

test('where the server moves the horse it rears by itself when its rider lets go a jump, until its next flags', async () => {
  const { player, client, connection, add, link, ticks } = await onFloor('1.18.30')
  add('horse', { x: 4, y: 1, z: 4 }, { can_power_jump: true, tamed: true, saddled: true })
  player.seat = { x: 0, y: 2, z: 0 }
  link(1)
  await ticks(2)
  client.input.setKey(ControlKey.Jump, true)
  await ticks(8)
  client.input.setKey(ControlKey.Jump, false)
  await ticks(6)
  assert.ok(player.position.y > 3.05, String(player.position.y))
  connection.receive('set_entity_data', { runtime_entity_id: 9n, metadata: [{ key: 'flags', type: 'long', value: { can_power_jump: true } }] })
  await ticks(30)
  near(player.position.y, 3)
})

test('the client moves the boat that it steers, and the server does not', async () => {
  const { physics, player, client, add, move, link, ticks, said } = await onFloor()
  add('boat', { x: 4, y: 1.375, z: 4 }, {}, { metadata: [{ key: 'flags', type: 'long', value: {} }, { key: 'boundingbox_width', type: 'float', value: 1.4 }, { key: 'boundingbox_height', type: 'float', value: 0.455 }, { key: 'buoyancy_data', type: 'string', value: '{}' }] })
  link(1)
  client.input.setKey(ControlKey.Forward, true)
  physics.waves.push(0.5)
  await ticks(5)
  assert.equal(physics.waves.length, 0)
  move({ x: 9, y: 1, z: 9 })
  await ticks(5)
  const { predicted_vehicle: vehicle, input_data: flags } = said()
  assert.deepEqual([vehicle, Array.isArray(flags) && flags.includes('client_predicted_vehicle')], [90n, true])
  assert.ok(player.position.x > 4 && player.position.x < 6, JSON.stringify(player.position))
  link(0)
  await ticks(2)
  assert.equal(said().predicted_vehicle, undefined)
})

test('the player gets off: it says where it stands, and clears the aim assist', async () => {
  const { player, client, connection, add, link, ticks } = await onFloor()
  add('pig', { x: 4, y: 1, z: 4 })
  link(2)
  await ticks(1)
  assert.equal(connection.names().at(-1), 'client_camera_aim_assist')
  client.input.setKey(ControlKey.Sneak, true)
  await ticks(1)
  assert.deepEqual(connection.names().slice(-3), ['interact', 'player_auth_input', 'client_camera_aim_assist'])
  const { params } = connection.sent.at(-3)!
  assert.ok('position' in params && params.position)
  near((params.position as Vec3).y, 1.001 + EYES)
  assert.deepEqual([player.riding, player.left, player.rideChanged], [undefined, undefined, false])
})

test('until 1.21.80 only who gets on something clears the aim assist, not who gets off', async () => {
  const { client, connection, add, link, ticks } = await onFloor('1.21.70')
  add('pig', { x: 4, y: 1, z: 4 })
  link(2)
  await ticks(1)
  assert.equal(connection.names().at(-1), 'client_camera_aim_assist')
  client.input.setKey(ControlKey.Sneak, true)
  await ticks(1)
  assert.equal(connection.names().at(-1), 'player_auth_input')
})

test('who knows better says where a boat starts, and when packets and ticks come', async () => {
  const { physics, player, connection, add, move, link, ticks } = await onFloor('1.21.124'), asked: unknown[] = []
  physics.startsAt = shown => ({ ...shown, z: 5 })
  physics.time = packet => { asked.push(packet); return asked.length * 1_000_000 }
  add('boat', { x: 4, y: 1.375, z: 4 })
  move({ x: 4, y: 1.375, z: 4 })
  link(1)
  await ticks(1)
  assert.equal(player.position.z, 5)
  assert.deepEqual([asked.some(packet => packet !== undefined), asked.includes(undefined)], [true, true])
  connection.receive('remove_entity', { entity_id_self: 90n })
})

test('before 1.21.30 who gets off a moving entity does so from where the last input had it', async () => {
  const leavesAt = async (version: string) => {
    const { client, connection, add, move, link, ticks, said } = await onFloor(version)
    add('pig', { x: 4, y: 1, z: 4 })
    link(1)
    await ticks(2)
    for (let i = 1; i <= 8; i++) { move({ x: 4 + i / 2, y: 1, z: 4 }); await ticks(1) }
    const last = said().position.x
    client.input.setKey(ControlKey.Sneak, true)
    await ticks(1)
    const [left] = connection.sent.flatMap(({ name, params }) => name === 'interact' && params.action_id === 'leave_vehicle' ? [params as { position: Vec3 }] : [])
    return Math.abs(left!.position.x - last)
  }
  near(await leavesAt('1.21.20'), 0)
  assert.ok(await leavesAt('1.21.30') > 0.1)
})

test('who steers a boat looks from its seat, also where the input has the boat instead of its rider', async () => {
  for (const version of ['1.20.30', '1.21.42', '1.26.70']) {
    const { state, player, add, link, ticks } = await onFloor(version)
    add('boat', { x: 4, y: 1.375, z: 4 })
    player.seat = { x: 0, y: 1.0200101, z: 0 }
    link(1)
    await ticks(3)
    near(eyesOf(state).y, 1.375 + 1.0200101)
    link(0)
    await ticks(2)
    assert.equal(player.sunk, 0)
  }
})

test('before 1.20.60 a boat is the client\'s own: the input only says where its rider was seen', async () => {
  const { client, connection, state, player, add, move, link, ticks, said } = await onFloor('1.20.50'), water = state.globals.registry.blocksByName['water']!.defaultState!
  for (let x = 0; x < 16; x++) for (let z = 0; z < 16; z++) for (let y = 1; y < 3; y++) setBlock(state.world, { x, y, z }, water)
  add('boat', { x: 4, y: 3, z: 4 })
  await ticks(2)
  for (let i = 1; i <= 4; i++) { move({ x: 4 + i / 5, y: 3, z: 4 }, { flags: 0 }); if (i < 4) await ticks(1) }
  link(1)
  // what the server has said until now is played, but for the last of it
  const seen: number[] = []
  for (let i = 0; i < 8; i++) { await ticks(1); seen.push(player.position.x) }
  const x = seen.at(-1)!
  assert.ok(x > 4.5 && x < 4.75, seen.join())
  move({ x: 9, y: 3, z: 4 })
  await ticks(4)
  near(player.position.x, x)
  client.input.setKey(ControlKey.Forward, true)
  await ticks(6)
  assert.equal(player.steered!.stood, false, 'in water')
  const { delta, input_data: flags, position } = said()
  assert.deepEqual([delta, Array.isArray(flags) && flags.includes('client_predicted_vehicle')], [STILL, false])
  assert.ok(Math.hypot(position.x - x, position.z - 4) > 0.3, `${position.x} ${position.z}`)
  // it goes away under its rider
  connection.receive('remove_entity', { entity_id_self: 90n })
  await ticks(1)
  assert.ok(!player.riding)
})

test('a boat that was the client\'s own goes back until 1.17.40 and from 1.20.0, to where the server had it, with the first move after the ride', async () => {
  const goesBack = async (version: string) => {
    const { client, physics, state, add, move, link, ticks } = await onFloor(version), water = state.globals.registry.blocksByName['water']!.defaultState!
    for (let x = 0; x < 16; x++) for (let z = 0; z < 16; z++) for (let y = 1; y < 3; y++) setBlock(state.world, { x, y, z }, water)
    add('boat', { x: 4, y: 3, z: 4 })
    move({ x: 4, y: 3, z: 4 })
    await ticks(2)
    link(1)
    client.input.setKey(ControlKey.Forward, true)
    await ticks(20)
    link(0)
    await ticks(1)
    const view = () => (physics as unknown as { entities: { views: Map<bigint, { position: Vec3 }> } }).entities.views.get(9n)!.position, left = view()
    move({ x: left.x, y: 3, z: left.z }, { flags: 0 })
    await ticks(1)
    return [Math.hypot(left.x - 4, left.z - 4) > 1, Math.hypot(view().x - 4, view().z - 4) < Math.hypot(left.x - 4, left.z - 4) - 1]
  }
  assert.deepEqual([await goesBack('1.20.50'), await goesBack('1.17.10'), await goesBack('1.19.80')], [[true, true], [true, true], [true, false]])
})

test('a horse that was the client\'s own stays where its rider has left it', async () => {
  const stays = async (version: string) => {
    const { client, physics, add, link, move, ticks } = await onFloor(version)
    add('horse', { x: 4, y: 1, z: 4 }, { saddled: true, tamed: true })
    move({ x: 4, y: 1, z: 4 })
    await ticks(6)
    link(1)
    client.input.setKey(ControlKey.Forward, true)
    await ticks(20)
    link(0)
    await ticks(1)
    const left = physics.shownAt(9n)!
    move(left)
    await ticks(1)
    const { x, z } = physics.shownAt(9n)!
    return [Math.hypot(left.x - 4, left.z - 4) > 1, Math.hypot(x - left.x, z - left.z) < 0.1]
  }
  assert.deepEqual([await stays('1.17.10'), await stays('1.20.50')], [[true, true], [true, true]])
})

test('before 1.17.30 who gets on a boat that still goes somewhere is taken to the last place that the server has said', async () => {
  const { physics, add, move, link, ticks } = await onFloor('1.17.10')
  add('boat', { x: 4, y: 1.375, z: 4 })
  await ticks(2)
  for (let i = 1; i <= 4; i++) { move({ x: 4 + i / 4, y: 1.375, z: 4 }, { flags: 0 }); await ticks(1) }
  const shown = [physics.shownAt(9n)!.x]
  link(1)
  for (let i = 0; i < 8; i++) { await ticks(1); shown.push(physics.shownAt(9n)!.x) }
  assert.ok(shown[0]! < 5, String(shown))
  near(shown.at(-1)!, 5)
})

test('before 1.19.10 a rider is where the last frame drew it, and before 1.19.70 on what the server moves', async () => {
  const seenAt = async (version: string, at?: number) => {
    const { physics, player, add, move, link, ticks } = await onFloor(version)
    if (at !== undefined) physics.drawnAt = () => at
    add('pig', { x: 4, y: 1, z: 4 })
    link(1)
    await ticks(2)
    for (let i = 1; i <= 8; i++) { move({ x: 4 + i / 2, y: 1, z: 4 }); await ticks(1) }
    return player.position.x
  }
  const [from, middle, to] = [await seenAt('1.19.60', 0), await seenAt('1.19.60', 0.5), await seenAt('1.19.60')]
  assert.ok(to > from + 0.1, `${from} ${to}`)
  near(middle, (from + to) / 2)
  near(await seenAt('1.19.70', 0.5), from)

  const boatAt = async (version: string, at: number) => {
    const { client, physics, player, add, link, ticks } = await onFloor(version)
    physics.drawnAt = seat => { seat(at); return at }
    add('horse', { x: 4, y: 1, z: 4 }, { saddled: true, tamed: true })
    link(1)
    await ticks(2)
    client.input.setKey(ControlKey.Forward, true)
    await ticks(8)
    return player.position.z
  }
  assert.ok(await boatAt('1.18.30', 1) > await boatAt('1.18.30', 0) + 0.05)
  near(await boatAt('1.19.10', 1), await boatAt('1.19.10', 0))
})

test('on 1.20.60 a boat is not the client\'s own, but still says how it rows', async () => {
  const rows = async (version: string) => {
    const { client, connection, add, link, ticks } = await onFloor(version)
    add('boat', { x: 4, y: 1.375, z: 4 })
    link(1)
    client.input.setKey(ControlKey.Forward, true)
    connection.sent.length = 0
    await ticks(4)
    const times = connection.sent.flatMap(({ name, params }) => name === 'animate' && 'boat_rowing_time' in params ? [params.boat_rowing_time ?? 0] : [])
    return [times.length, Math.max(0, ...times) > 0, connection.names().includes('move_entity')]
  }
  assert.deepEqual([await rows('1.20.50'), await rows('1.20.61'), await rows('1.20.71')], [[8, true, true], [8, true, false], [0, false, false]])
})

test('the server is told of the boat and the horse that are the client\'s own', async () => {
  const jumps = async (version: string, held: number) => {
    const { client, connection, player, add, link, ticks } = await onFloor(version)
    add('horse', { x: 4, y: 1, z: 4 }, { can_power_jump: true, tamed: true, saddled: true })
    link(1)
    await ticks(2)
    assert.deepEqual([player.steered?.entityId, player.steered?.onGround, player.steered?.paddles], [9n, true, undefined])
    client.input.setKey(ControlKey.Jump, true)
    await ticks(held)
    client.input.setKey(ControlKey.Jump, false)
    await ticks(3)
    link(0)
    await ticks(1)
    assert.equal(player.steered, undefined)
    return connection.sent.flatMap(({ name, params }) => name === 'rider_jump' ? [params.jump_strength] : [])
  }
  assert.deepEqual([await jumps('1.19.80', 5), await jumps('1.18.30', 5), await jumps('1.18.30', 1), await jumps('1.19.80', 12), await jumps('1.18.30', 12)], [[40], [40], [0], [90], [90]])
  const { client, player, add, link, ticks } = await onFloor('1.19.80')
  add('boat', { x: 4, y: 1.375, z: 4 })
  link(1)
  client.input.setKey(ControlKey.Forward, true)
  await ticks(4)
  assert.equal(player.steered!.stood, true)
  assert.ok(player.steered!.paddles!.left > 0 && player.steered!.paddles!.left === player.steered!.paddles!.right)
})

test('a horse still turns to where the server has turned it before the ride; from 1.20.0 to 1.20.50 it stays there until then', async () => {
  const rides = async (version: string) => {
    const { client, player, add, move, link, ticks } = await onFloor(version)
    add('horse', { x: 4, y: 1, z: 4 }, { saddled: true, tamed: true })
    await ticks(6)
    move({ x: 4, y: 1, z: 4 }, { rotation: { yaw: 0, pitch: 90, head_yaw: 90 } })
    link(1)
    client.input.setKey(ControlKey.Forward, true)
    const turns: number[] = [], ways: number[] = []
    for (let i = 0; i < 24; i++) {
      await ticks(1)
      const { yaw, position: { x, z } } = player.steered!
      turns.push(yaw)
      ways.push(Math.hypot(x - 4, z - 4))
    }
    return { most: Math.max(...turns), last: turns.at(-1)!, ways }
  }
  const [old, kept, forgot] = [await rides('1.17.40'), await rides('1.20.50'), await rides('1.18.0')]
  assert.ok(old.most > 40 && old.last < old.most / 2, `${old.most} ${old.last}`)
  assert.ok(kept.most > 40 && kept.last < kept.most / 2, `${kept.most} ${kept.last}`)
  assert.ok(forgot.most < old.most, `${forgot.most}`)
  // one tick's way from where it stood
  const starts = (ways: number[]) => ways.filter(way => Math.abs(way - 0.25) < 1e-3).length
  assert.ok(starts(kept.ways) > starts(old.ways) && starts(forgot.ways) === 1, `${starts(kept.ways)} ${starts(old.ways)} ${starts(forgot.ways)}`)
  assert.ok([old, kept, forgot].every(({ ways }) => ways.at(-1)! > 1))
})

test('before 1.20.60 a horse that has leapt rears until the server says that it does not, and says when it lands', async () => {
  const { client, connection, player, add, link, ticks } = await onFloor('1.19.80')
  add('horse', { x: 4, y: 1, z: 4 }, { can_power_jump: true, tamed: true, saddled: true })
  link(1)
  await ticks(2)
  const sits = player.position.y
  client.input.setKey(ControlKey.Jump, true)
  await ticks(5)
  client.input.setKey(ControlKey.Jump, false)
  await ticks(40)
  assert.deepEqual(connection.sent.flatMap(({ name, params }) => name === 'entity_event' ? [params] : []), [{ runtime_entity_id: 9n, event_id: 'fall', data: 0 }])
  assert.ok(player.position.y > sits + 0.1)
  connection.receive('set_entity_data', { runtime_entity_id: 9n, metadata: [{ key: 'flags', type: 'long', value: { can_power_jump: true, tamed: true, saddled: true } }], properties: { ints: [], floats: [] }, tick: 0n })
  await ticks(20)
  near(player.position.y, sits)
})

test('from 1.19.60 to 1.20.15 who gets off says so, and from 1.20.10 who gets on', async () => {
  const links = async (version: string) => {
    const { client, connection, add, link, ticks } = await onFloor(version)
    add('pig', { x: 4, y: 1, z: 4 })
    link(1)
    await ticks(2)
    client.input.setKey(ControlKey.Sneak, true)
    await ticks(1)
    return connection.sent.flatMap(({ name, params }) => name === 'set_entity_link' ? [[params.link.type, params.link.ridden_entity_id, params.link.rider_entity_id]] : [])
  }
  const [on, off] = [[1, 90n, 10n], [0, 90n, 10n]]
  assert.deepEqual([await links('1.19.50'), await links('1.19.60'), await links('1.20.10'), await links('1.20.30')], [[], [off], [on, off], []])
})

test('a boat goes by what the client draws for its big waves', async () => {
  const heights = async (roll: number) => {
    const { physics, state, add, link, ticks, said } = await onFloor(), water = state.globals.registry.blocksByName['water']!.defaultState!
    for (let x = 0; x < 16; x++) for (let z = 0; z < 16; z++) for (let y = 1; y < 3; y++) setBlock(state.world, { x, y, z }, water)
    add('boat', { x: 4, y: 3, z: 4 }, {}, { metadata: [{ key: 'flags', type: 'long', value: {} }, { key: 'boundingbox_width', type: 'float', value: 1.4 }, { key: 'boundingbox_height', type: 'float', value: 0.455 }] })
    link(1)
    const found: number[] = []
    for (let tick = 0; tick < 12; tick++) {
      physics.waves.push(roll)
      await ticks(1)
      found.push(said().position.y)
    }
    return found
  }
  const [small, again, big] = [await heights(0.5), await heights(0.5), await heights(0.01)]
  assert.deepEqual(again, small)
  assert.notDeepEqual(big, small)
})

test('a boat that waits has big waves too', async () => {
  const ages = async (type: string, roll: number) => {
    const { physics, add, ticks } = await onFloor('1.20.50')
    add(type, { x: 4, y: 3, z: 4 })
    await ticks(1)
    const age = () => (physics as unknown as { entities: { views: Map<bigint, { age: number }> } }).entities.views.get(9n)!.age, from = age()
    for (let tick = 0; tick < 3; tick++) { physics.waves.push(roll); await ticks(1) }
    return age() - from
  }
  assert.deepEqual([await ages('boat', 0.5), await ages('boat', 0.01), await ages('pig', 0.01)], [3, 30, 3])
})

test('who jumps off clears the aim assist only when the server answers within a tick', async () => {
  const clears = async (answersAfter: number) => {
    const { client, connection, add, link, ticks } = await onFloor()
    add('llama', { x: 4, y: 1, z: 4 }, { tamed: true })
    link(1)
    await ticks(2)
    connection.sent.length = 0
    client.input.setKey(ControlKey.Jump, true)
    for (let tick = 0; tick < 6; tick++) {
      await ticks(1)
      if (connection.names().filter(name => name === 'interact').length && answersAfter-- === 0) link(0)
    }
    assert.ok(connection.names().includes('interact'))
    return connection.names().includes('client_camera_aim_assist')
  }
  assert.deepEqual([await clears(0), await clears(1)], [true, false])
})

test('who gets on something stops in that tick before 1.21.120, and in the next from then on', async () => {
  const deltas = async (version: string) => {
    const { connection, add, link, ticks } = await onFloor(version)
    await ticks(3)
    add('minecart', { x: 4, y: 1, z: 4 })
    link(2)
    connection.sent.length = 0
    await ticks(2)
    return connection.sent.flatMap(p => p.name === 'player_auth_input' ? [Math.fround(p.params.delta.y) === 0] : [])
  }
  assert.deepEqual([await deltas('1.21.111'), await deltas('1.21.120')], [[true, true], [false, true]])
})

test('before 1.21.30 the player gets off a thousandth lower', async () => {
  const heightAfter = async (version: string) => {
    const { client, connection, add, link, ticks } = await onFloor(version)
    add('pig', { x: 4, y: 1, z: 4 })
    link(2)
    await ticks(1)
    client.input.setKey(ControlKey.Sneak, true)
    await ticks(1)
    return connection.sent.flatMap(p => p.name === 'interact' && p.params.action_id === 'leave_vehicle' ? [(p.params as { position: Vec3 }).position.y] : []).at(-1)!
  }
  near(await heightAfter('1.21.30') - await heightAfter('1.21.20'), 0.001)
})

test('an entity that is not there is not followed, and one that goes away leaves its rider', async () => {
  for (const version of ['1.26.70', '1.21.20']) {
    const { player, connection, add, link, ticks } = await onFloor(version)
    add('minecart', { x: 4, y: 1, z: 4 })
    link(2)
    await ticks(2)
    connection.receive('remove_entity', { entity_id_self: 90n })
    await ticks(2)
    assert.deepEqual([player.riding, player.position.y < 1 + EYES + 0.5], [undefined, true])
  }
  const { player, connection, move, ticks } = await onFloor()
  move({ x: 1, y: 1, z: 1 })
  connection.receive('add_entity', { entity_type: 'minecraft:pig', attributes: [], metadata: [] })
  connection.receive('add_entity', { runtime_entity_id: 7n, entity_type: 'minecraft:pig', attributes: [], metadata: [] })
  player.riding = { entityId: 8n, driver: true, angularVelocity: 0 }
  await ticks(1)
  assert.equal(player.rideChanged, false)
})

test('an entity just under the top of a block stands on it, but not a minecart', async () => {
  const heightOf = async (type: string) => {
    const { player, add, move, link, ticks } = await onFloor()
    add(type, { x: 4, y: 1, z: 4 })
    player.seat = { x: 0, y: 2, z: 0 }
    link(2)
    move({ x: 5, y: 0.995, z: 4 })
    await ticks(3)
    return player.position.y
  }
  const [pig, minecart] = [await heightOf('pig'), await heightOf('minecart')]
  assert.ok(pig > minecart, `${pig} ${minecart}`)
})

test('a boat is solid: the player steps on it', async () => {
  const { player, client, add, ticks } = await onFloor()
  add('boat', { x: 0.5, y: 1.375, z: 3 })
  client.input.setKey(ControlKey.Forward, true)
  let top = 0
  for (let i = 0; i < 20; i++) { await ticks(1); top = Math.max(top, player.position.y) }
  assert.ok(top > 1.4 + EYES, String(top))
})

test('a boat goes where the server moves it at once before 1.21.0, and from 1.19.70 before the player moves', async () => {
  const lands = async (version: string) => {
    const { player, connection, add, move, ticks } = await onFloor(version)
    add('boat', { x: 0.5, y: 1.375, z: 0.5 })
    connection.receive('move_player', { runtime_id: 1, position: { x: 0.5, y: 1.5 + EYES, z: 0.5 }, pitch: 0, yaw: 0, head_yaw: 0, mode: 'teleport', on_ground: true, ridden_runtime_id: 0, tick: 1n } as never)
    move({ x: 0.5, y: 1.375, z: 0.5 })
    await ticks(6)
    const from = player.position.y, ys: number[] = []
    for (let i = 1; i <= 8; i++) { move({ x: 0.5, y: 1.375 - i / 100, z: 0.5 }); await ticks(1); ys.push(Math.round((from - player.position.y) * 1000) / 1000) }
    return ys
  }
  const [after, before, glides] = [await lands('1.19.60'), await lands('1.20.80'), await lands('1.21.0')]
  assert.deepEqual([after[2], before[2]], [0.02, 0.03])
  assert.ok(glides[2]! < 0.01, glides.join())
})

test('before 1.20.0 the eyes of who swims are lower at once, and then little by little', async () => {
  const sinks = async (version: string) => {
    const { client, connection, player, state, ticks } = await onFloor(version), water = state.globals.registry.blocksByName['water']!.defaultState!
    for (let x = 0; x < 16; x++) for (let z = 0; z < 16; z++) for (let y = 1; y < 6; y++) setBlock(state.world, { x, y, z }, water)
    await ticks(2)
    client.input.setKey(ControlKey.Forward, true)
    client.input.setKey(ControlKey.Sprint, true)
    await ticks(1)
    // it swims when the server says so
    connection.receive('set_entity_data', { runtime_entity_id: 1n, metadata: [{ key: 'flags', type: 'long', value: { swimming: true, sprinting: true } }], tick: 0n })
    const sunk = new Set<number>()
    for (let i = 0; i < 8; i++) { await ticks(1); sunk.add(player.sunk) }
    return [sunk.size > 3, sunk.has(1.2)]
  }
  assert.deepEqual([await sinks('1.19.80'), await sinks('1.20.80')], [[false, true], [true, false]])
})

test('who swims is faster near a dolphin, once it has looked for one', async () => {
  const swum = async (dolphin: boolean) => {
    const { state: { world, globals: { registry } }, player, client: { input }, add, ticks } = await onFloor()
    for (let cz = 0; cz < 3; cz++) {
      columnAt(world, 0, cz)
      for (let x = 0; x < 3; x++) for (let z = 0; z < 16; z++) for (let y = 0; y < 8; y++) setBlock(world, { x, y, z: cz * 16 + z }, registry.blocksByName[y ? 'water' : 'stone']!.defaultState!)
    }
    // one for each block of the way
    add('cod', { x: 0.5, y: 2, z: 1 })
    if (dolphin) for (let z = 0; z < 48; z++) add('dolphin', { x: 0.5, y: 2, z }, {}, { runtime_id: BigInt(100 + z), unique_id: BigInt(200 + z) })
    for (const key of [ControlKey.Forward, ControlKey.Sprint]) input.setKey(key, true)
    await ticks(90)
    return player.position.z
  }
  const [alone, helped] = [await swum(false), await swum(true)]
  assert.ok(helped > alone + 1, `${helped} ${alone}`)
})

test('what is worn, a correction that comes too soon, a block that is replaced, and flying', async () => {
  const { player, client, state, connection, ticks } = await onFloor()
  state.inventory.apply([
    ['armor 1', { name: 'elytra', count: 1, metadata: 0, stackId: 1 }],
    ['armor 2', { name: 'leather_leggings', count: 1, metadata: 0, stackId: 3 }],
    ['armor 3', { name: 'leather_boots', count: 1, metadata: 0, stackId: 2, nbt: root({ ench: compounds([{ id: short(7), lvl: short(3) }]) }) }]
  ])
  connection.receive('update_block', { position: { x: 0, y: 0, z: 0 }, block_runtime_id: state.globals.registry.blocksByName['dirt']!.defaultState!, flags: {}, layer: 0 })
  connection.receive('update_block', { position: { x: 0, y: 0, z: 0 }, block_runtime_id: state.globals.registry.blocksByName['water']!.defaultState!, flags: {}, layer: 1 })
  // of an old version, outside the world, and nowhere
  for (const at of [{ coordinates: { x: 0, y: 1, z: 0 } }, { position: { x: 0, y: 1000, z: 0 } }, {}]) connection.receive('update_block', { ...at, block_runtime_id: state.globals.registry.blocksByName['air']!.defaultState!, flags: {}, layer: 0 })
  await ticks(1)
  connection.receive('correct_player_move_prediction', { prediction_type: 'player', position: { x: 2.5, y: 1 + EYES, z: 0.5 }, delta: STILL, on_ground: true, tick: player.tick - 1n })
  await ticks(1)
  near(player.position.x, 0.5)
  await ticks(1)
  near(player.position.x, 2.5)
  player.gameMode = 'creative'
  Object.assign(player.abilities, { mayFly: true, flying: true })
  client.input.setKey(ControlKey.Jump, true)
  await ticks(3)
  assert.ok(player.abilities.flying && player.position.y > 1 + EYES)
})

test('a trident with Riptide is not drawn on land', async () => {
  const { client, player, state, ticks, said } = await onFloor()
  const flags = () => said().input_data as unknown as string[]
  state.globals.items.register([{ name: 'minecraft:trident', runtime_id: 5 }])
  const hold = (more: Partial<Item>) => { state.inventory.apply([['inventory 0', { name: 'trident', count: 1, metadata: 0, stackId: 1, ...more }]]) }
  hold({ nbt: root({ ench: compounds([{ id: short(30), lvl: short(3) }]) }) })
  client.internals.interaction.useItem()
  await ticks(1)
  assert.deepEqual([player.using, flags().includes('start_using_item')], [undefined, false])
  hold({})
  client.internals.interaction.useItem()
  await ticks(1)
  assert.deepEqual([player.using?.item.name, flags().includes('start_using_item')], ['trident', true])
})

test('a trident with Riptide takes the player with it in water, and not on land', async () => {
  const flown = async (water: boolean) => {
    const { state: { world, globals: { registry } }, player, ticks } = await onFloor()
    if (water) for (let x = 0; x < 16; x++) for (let z = 0; z < 16; z++) for (let y = 1; y < 7; y++) setBlock(world, { x, y, z }, registry.blocksByName['water']!.defaultState!)
    await ticks(2)
    player.riptide = 3
    await ticks(3)
    assert.equal(player.riptide, 0)
    return player.position.z
  }
  assert.deepEqual([await flown(true) > 2, await flown(false)], [true, 0.5])
})

test('who eats walks slowly', async () => {
  const walked = async (eats: boolean) => {
    const { state, player, client, ticks, said } = await onFloor()
    state.globals.items.register([{ name: 'minecraft:apple', runtime_id: 257 }])
    state.inventory.apply([['inventory 0', { name: 'apple', count: 1, metadata: 0, stackId: 1 }]])
    client.input.setKey(ControlKey.Forward, true)
    if (eats) client.internals.interaction.useItem()
    await ticks(1)
    const { input_data: flags } = said()
    assert.equal(Array.isArray(flags) && flags.includes('start_using_item'), eats)
    await ticks(9)
    return player.position.z - 0.5
  }
  assert.ok(await walked(true) < await walked(false) / 2)
})

test('in 1.16.201 a jump is a packet of its own before the input', async () => {
  const { client, connection, ticks } = await onFloor('1.16.201')
  connection.sent.length = 0
  client.input.setKey(ControlKey.Jump, true)
  await ticks(1)
  const [first, second] = connection.sent
  assert.deepEqual([first?.name === 'player_action' && first.params.action, second?.name], ['jump', 'player_auth_input'])
})

test('where the vehicles have their tick first a horse has none in the tick of the mount, and goes by the look of the tick before', async () => {
  const rides = async (version: string) => {
    const { client, player, add, link, ticks } = await onFloor(version)
    add('horse', { x: 4, y: 1, z: 4 }, { saddled: true, tamed: true }, { yaw: 90 })
    await ticks(1)
    link(1)
    await ticks(1)
    const { yaw } = player.steered!
    await ticks(3)
    client.input.look(-60, 0)
    await ticks(1)
    const { pitch } = player.steered!
    await ticks(1)
    return [yaw === 90, pitch, player.steered!.pitch]
  }
  assert.deepEqual([await rides('1.17.10'), await rides('1.17.40')], [[true, 0, -30], [false, -30, -30]])
})
