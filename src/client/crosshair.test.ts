import assert from 'node:assert/strict'
import { test } from 'node:test'
import { blockOnRay, directionTo, entityOnRay, lookedAt, outlineOf } from './crosshair.ts'
import { entityOf, stateOf } from '../../test/support/fake.ts'
import type { Vec3 } from '../protocol/packets.ts'
import { columnAt, setBlock } from '../state/world.ts'

const EYES = { x: 0.5, y: 101.62, z: 0.5 }

/** The eyes are at EYES, and these blocks are in the column there. */
function standing (blocks: Record<string, Vec3> = {}, version = '1.21.42') {
  const state = stateOf({ player: { entityId: 1n, position: EYES } }, version), id = (name: string) => state.globals.registry.blocksByName[name]!.defaultState!
  columnAt(state.world, 0, 0)
  for (const [name, position] of Object.entries(blocks)) setBlock(state.world, position, id(name))
  return { state, id }
}
const round = ({ x, y, z }: Vec3) => [x, y, z].map(n => Math.round(n * 1000) / 1000 + 0)

test('where the eyes look', () => {
  const at = (pitch: number, yaw: number) => round(directionTo({ pitch, yaw }))
  assert.deepEqual([at(0, 0), at(0, 90), at(90, 0), at(-90, 0), at(0, 180)], [[0, 0, 1], [-1, 0, 0], [0, -1, 0], [0, 1, 0], [0, 0, -1]])
})

test('the first block, and the face that the ray enters', () => {
  const { state: { world } } = standing({ stone: { x: 0, y: 101, z: 3 }, dirt: { x: 0, y: 101, z: 5 }, oak_planks: { x: 3, y: 101, z: 0 }, glass: { x: 0, y: 99, z: 0 } })
  const seen = (pitch: number, yaw: number, skip?: string) => {
    const hit = blockOnRay(world, EYES, directionTo({ pitch, yaw }), skip === undefined ? undefined : new Set([skip]))
    return hit && [hit.position.x, hit.position.y, hit.position.z, hit.face, Math.round(hit.distance * 100) / 100]
  }
  assert.deepEqual([seen(0, 0), seen(0, -90), seen(90, 0)], [[0, 101, 3, 2, 2.5], [3, 101, 0, 4, 2.5], [0, 99, 0, 1, 1.62]])
  assert.deepEqual(seen(0, 0, '0 101 3'), [0, 101, 5, 2, 4.5])
  assert.deepEqual([seen(-90, 0), seen(0, 180)], [undefined, undefined])
})

test('who swims looks from lower', () => {
  const { state } = standing({ stone: { x: 0, y: 101, z: 3 }, dirt: { x: 0, y: 100, z: 3 } }), looksAt = () => lookedAt(state).block?.position.y
  assert.equal(looksAt(), 101)
  state.player.sunk = 1.22
  assert.equal(looksAt(), 100)
})

test('a block that is too far', () => {
  const { state: { world } } = standing({ stone: { x: 0, y: 101, z: 6 } }, '1.26.60'), ahead = directionTo({ pitch: 0, yaw: 0 })
  // the middle of the block counts
  const from = (z: number) => blockOnRay(world, { ...EYES, y: 101.5, z }, ahead)?.position.z
  assert.deepEqual([from(0.79), from(0.81)], [undefined, 6])
  // but not in 1.20.80 and 1.21.0
  assert.deepEqual(['1.20.71', '1.20.80', '1.21.0', '1.21.20'].map(version => blockOnRay(standing({ stone: { x: 0, y: 101, z: 6 } }, version).state.world, EYES, ahead)?.position.z), [undefined, 6, 6, undefined])
  // the ray ends in its cell, but before its box
  const { state, id } = standing({}, '1.26.60')
  setBlock(state.world, { x: 0, y: 101, z: 6 }, id('oak_fence'))
  assert.deepEqual([5.2, 5.6].map(reach => blockOnRay(state.world, { ...EYES, z: 0.9 }, ahead, undefined, reach, Infinity)?.position.z), [undefined, 6])
})

test('the outline of a block is not what stops a body', () => {
  const { state: { world }, id } = standing({}, '1.26.60')
  const height = (name: string) => Math.round(Math.max(0, ...outlineOf(world, id(name)).map(box => box[4]!)) * 100) / 100
  assert.deepEqual([height('oak_fence'), height('short_grass'), height('torch'), height('stone')], [1, 0.76, 0.6, 1])
  assert.deepEqual(['air', 'water', 'lava', 'structure_void'].map(name => outlineOf(world, id(name))), [[], [], [], []])
})

test('without outlines it is what stops a body, and a block that is not known is a cube', () => {
  const { state: { world }, id } = standing(), { registry } = world
  registry.blockSelectionShapes = undefined
  assert.equal(outlineOf(world, id('oak_fence'))[0]![4], 1.5)
  registry.blockCollisionShapes = undefined
  assert.deepEqual(outlineOf(world, id('oak_fence')), [[0, 0, 0, 1, 1, 1]])
})

test('an entity before a block, but not the player, what it rides or what lies about', () => {
  const { state } = standing({ stone: { x: 0, y: 101, z: 4 } }), size = new Map<string, unknown>([['boundingbox_width', 0.8], ['boundingbox_height', 1]])
  const put = (type: string, id: bigint, z: number, more = size) => { state.entities.set(id, entityOf(type, id, { position: { x: 0.5, y: 101, z }, metadata: more })) }
  assert.equal(lookedAt(state).block?.position.z, 4)
  put('player', 1n, 1.5)
  put('item', 2n, 2)
  put('ender_pearl', 12n, 2)
  put('pig', 3n, 2, new Map())
  put('pig', 4n, 8)
  put('horse', 5n, 2)
  state.player.riding = { entityId: 5n, driver: true, angularVelocity: 0 }
  assert.equal(lookedAt(state).entityId, undefined)
  put('pig', 6n, 3)
  put('boat', 7n, 3.5)
  assert.deepEqual([lookedAt(state).entityId, lookedAt(state).block], [6n, undefined])
  put('boat', 8n, 2.5)
  assert.equal(entityOnRay(state, EYES, directionTo({ pitch: 0, yaw: 0 }))?.entityId, 8n)
  state.input.camera.pitch = -90
  assert.deepEqual(lookedAt(state), {})
})

test('of an entity and a block the nearer one, and an entity alone', () => {
  const { state, id } = standing({ stone: { x: 0, y: 101, z: 2 } }), size = new Map([['boundingbox_width', 1], ['boundingbox_height', 0.7]])
  state.entities.set(9n, entityOf('pig', 9n, { position: { x: 0.5, y: 101, z: 4 }, metadata: size }))
  assert.deepEqual([lookedAt(state).block?.position.z, lookedAt(state).entityId], [2, undefined])
  setBlock(state.world, { x: 0, y: 101, z: 2 }, id('air'))
  assert.deepEqual(lookedAt(state), { entityId: 9n })
})

test('tnt is pointed at around its position, and a wind charge from a block away', () => {
  const { state } = standing({}), looks = directionTo({ pitch: 0, yaw: 0 })
  const above = (type: string, size: number, y: number) => {
    state.entities.set(9n, entityOf(type, 9n, { position: { x: 0.5, y: EYES.y + y, z: 3 }, metadata: new Map([['boundingbox_width', size], ['boundingbox_height', size]]) }))
    return entityOnRay(state, EYES, looks)?.entityId
  }
  assert.deepEqual([above('tnt', 0.98, 0.55), above('tnt', 0.98, 0.65), above('tnt', 0.98, -0.65)], [9n, undefined, undefined])
  // it has just come: its position is taken for its floor
  state.entities.get(9n)!.since = state.player.tick - 1n
  state.entities.get(9n)!.position.y = EYES.y - 0.95
  assert.equal(entityOnRay(state, EYES, looks)?.entityId, 9n)
  state.player.tick++
  assert.equal(entityOnRay(state, EYES, looks), undefined)
  assert.deepEqual([above('tnt_minecart', 0.98, -0.65), above('tnt_minecart', 0.98, 0.55)], [9n, undefined])
  assert.deepEqual([above('wind_charge_projectile', 0.3125, 0.95), above('wind_charge_projectile', 0.3125, 1.05)], [9n, undefined])
})

test('the nearest of the boxes of a block', () => {
  const { state: { world } } = standing({ stone: { x: 0, y: 101, z: 2 } }), { registry } = world
  for (const boxes of [[[0, 0, 0.5, 1, 1, 1], [0, 0, 0.2, 1, 1, 0.5]], [[0, 0, 0.2, 1, 1, 0.5], [0, 0, 0.5, 1, 1, 1]]]) {
    registry.blockSelectionShapes = { blocks: { stone: 0 }, shapes: { 0: boxes } }
    assert.equal(blockOnRay(world, EYES, directionTo({ pitch: 0, yaw: 0 }))?.distance.toFixed(2), '1.70')
  }
})
