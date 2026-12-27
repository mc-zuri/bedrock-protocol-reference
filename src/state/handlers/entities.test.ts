import assert from 'node:assert/strict'
import { test } from 'node:test'
import { applyPacket } from './index.ts'
import type { PacketsIn } from '../../protocol/packets.ts'
import type { PacketIn } from '../../protocol/wire.ts'
import { packet } from '../../../test/support/fake-connection.ts'
import { entityOf, stateOf } from '../../../test/support/fake.ts'

/** A pig (runtime id 9, unique id 90), and the player (1 and 10). */
function withPig () {
  const state = stateOf({ player: { entityId: 1n, uniqueId: 10n } }), pig = entityOf('pig', 90n)
  state.entities.set(9n, pig)
  const receive = <Name extends keyof PacketsIn>(name: Name, params: object) => { applyPacket(state, { name, params: packet(name, params) } as PacketIn<Name>); assert.deepEqual(state.problems, []) }
  return { state, pig, receive }
}

test('move_entity has all of where an entity is', () => {
  const { state, pig, receive } = withPig()
  const move = { position: { x: 1, y: 2, z: 3 }, rotation: { pitch: 4, yaw: 5, head_yaw: 6 } }
  receive('move_entity', { runtime_entity_id: 9n, flags: 1, ...move })
  assert.deepEqual([pig.position, pig.rotation, pig.onGround], [{ x: 1, y: 2, z: 3 }, { pitch: 4, yaw: 5, headYaw: 6 }, true])
  receive('move_entity', { runtime_entity_id: 9n, flags: 2, ...move })
  assert.equal(pig.onGround, false)
  receive('move_entity', { runtime_entity_id: 8n, flags: 1, ...move })
  assert.equal(state.entities.size, 1)
})

test('move_entity_delta has only what changes, and angles in a byte', () => {
  const { state, pig, receive } = withPig()
  receive('move_entity_delta', { runtime_entity_id: 9n, flags: { on_ground: true }, x: 1, rot_y: 64 })
  assert.deepEqual([pig.position, pig.rotation, pig.onGround], [{ x: 1, y: 0, z: 0 }, { pitch: 0, yaw: 90, headYaw: 0 }, true])
  receive('move_entity_delta', { runtime_entity_id: 9n, on_ground: true, y: 2, z: 3, rot_x: 192, rot_z: 32 })
  assert.deepEqual([pig.position, pig.rotation, pig.onGround], [{ x: 1, y: 2, z: 3 }, { pitch: -90, yaw: 90, headYaw: 45 }, true])
  receive('move_entity_delta', { runtime_entity_id: 9n })
  assert.equal(pig.onGround, false)
  receive('move_entity_delta', { runtime_entity_id: 8n, x: 1 })
  assert.equal(state.entities.size, 1)
})

test('set_entity_link: the player gets on, as the driver or not, and off', () => {
  const { state: { player }, receive } = withPig()
  const link = (type: number, more: object = {}) => { receive('set_entity_link', { link: { ridden_entity_id: 90n, rider_entity_id: 10n, type, ...more } }); return player.riding }
  assert.equal(link(1, { rider_entity_id: 11n }), undefined, 'another player')
  assert.equal(link(1, { ridden_entity_id: 91n }), undefined, 'an entity that is not there')
  assert.deepEqual(link(1), { entityId: 9n, driver: true, angularVelocity: 0 })
  assert.deepEqual(link(2, { angular_velocity: 3 }), { entityId: 9n, driver: false, angularVelocity: 3 })
  assert.equal(link(0), undefined)
})

test('metadata and attributes of an entity, and the seat of the player', () => {
  const { state, pig, receive } = withPig(), seat = { x: 0, y: 1, z: 0 }
  receive('set_entity_data', { runtime_entity_id: 9n, metadata: [{ key: 'boundingbox_width', type: 'float', value: 0.9 }] })
  receive('set_entity_data', { runtime_entity_id: 1n, metadata: [{ key: 'rider_seat_position', type: 'vec3f', value: seat }] })
  receive('update_attributes', { runtime_entity_id: 9n, attributes: [{ name: 'minecraft:movement', current: 0.25 }] })
  assert.deepEqual([[...pig.metadata], [...pig.attributes], state.player.seat], [[['boundingbox_width', 0.9]], [['minecraft:movement', 0.25]], seat])
})
