import assert from 'node:assert/strict'
import { test } from 'node:test'
import { BlockLayer } from '../protocol/enums.ts'
import { root, string } from '../protocol/nbt.ts'
import { blockKey, columnAt, setBlock } from '../state/world.ts'
import { createWorldAdapter } from './world-adapter.ts'
import { emptyWorld, id } from '../../test/support/world.ts'

test('a section that the server has not sent is a floor under the feet, and one of only air is air', () => {
  const world = emptyWorld()
  let feet = 40.5
  const adapter = createWorldAdapter(world, () => feet)
  const at = (y: number) => adapter.getBlock({ x: 0, y, z: 0 })?.name
  assert.deepEqual([at(39), at(40), at(41)], ['bedrock', undefined, undefined], 'no column')

  columnAt(world, 0, 0)
  world.air.set('0 0', new Set([2]))
  assert.deepEqual([at(39), at(31), at(-64), at(-65)], ['air', 'bedrock', 'bedrock', undefined], 'under the world is nothing')
  feet = 400
  assert.deepEqual([at(319), at(320)], ['bedrock', undefined], 'nor over it')
})

test('a section that the player has not read is solid', () => {
  const world = emptyWorld(), adapter = createWorldAdapter(world, () => 40.5), at = () => adapter.getBlock({ x: 0, y: 41, z: 0 })?.name
  columnAt(world, 0, 0)
  world.air.set('0 0', new Set([2]))
  assert.equal(at(), 'air')
  world.unread.set('0 0', new Set([2]))
  assert.equal(at(), 'bedrock')
})

test('createWorldAdapter returns cached prismarine-block instances with position and layer-1 waterlogging', () => {
  const world = emptyWorld()
  const adapter = createWorldAdapter(world)
  assert.equal(adapter.getBlock({ x: 0.4, y: 1.2, z: 0.8 }), null)

  columnAt(world, 0, 0)
  setBlock(world, { x: 1, y: 2, z: 3 }, id('stone'), BlockLayer.Normal)
  const stone1 = adapter.getBlock({ x: 1.9, y: 2.1, z: 3.5 })
  const stone2 = adapter.getBlock({ x: 1, y: 2, z: 3 })
  assert.equal(stone1?.name, 'stone')
  assert.equal(stone2?.name, 'stone')
  assert.equal(stone1?.liquid, undefined)

  // waterlogged block: layer 0 stone/slab + layer 1 water
  setBlock(world, { x: 2, y: 2, z: 3 }, id('stone'), BlockLayer.Normal)
  setBlock(world, { x: 2, y: 2, z: 3 }, id('water'), BlockLayer.Liquid)
  const wet = adapter.getBlock({ x: 2, y: 2, z: 3 })
  assert.equal(wet?.name, 'stone')
  assert.equal(wet?.liquid?.name, 'water')

  // non-liquid on layer 1 does not attach liquid
  setBlock(world, { x: 3, y: 2, z: 3 }, id('stone'), BlockLayer.Normal)
  setBlock(world, { x: 3, y: 2, z: 3 }, id('stone'), BlockLayer.Liquid)
  const dry = adapter.getBlock({ x: 3, y: 2, z: 3 })
  assert.equal(dry?.liquid, undefined)

  // air-only section (no decoded chunk section) returns air with no layer-1 liquid
  world.air.set('0 0', new Set([2]))
  const air = adapter.getBlock({ x: 0, y: 35, z: 0 })
  assert.equal(air?.name, 'air')
  assert.equal(air?.liquid, undefined)
})

test('what has a shape collides, and how far a piston is out', () => {
  const world = emptyWorld(), adapter = createWorldAdapter(world), at = { x: 1, y: 2, z: 3 }
  columnAt(world, 0, 0)
  const boxOf = (name: string) => { setBlock(world, at, id(name)); return adapter.getBlock(at)?.boundingBox }
  assert.deepEqual([boxOf('stone'), boxOf('air')], ['block', 'empty'])
  const progress = (type: string) => { world.blockEntities.set(blockKey(at), root({ id: string(type), Progress: { type: 'float', value: 0.5 } })); return adapter.pistonProgress(1, 2, 3) }
  assert.deepEqual([adapter.pistonProgress(1, 2, 3), progress('PistonArm'), progress('Chest')], [undefined, 0.5, undefined])
})
