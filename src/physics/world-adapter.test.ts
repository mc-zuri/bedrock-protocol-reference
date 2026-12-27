import assert from 'node:assert/strict'
import { test } from 'node:test'
import { BlockLayer } from '../protocol/enums.ts'
import { columnAt, setBlock } from '../state/world.ts'
import { columnLoaded, createWorldAdapter } from './world-adapter.ts'
import { emptyWorld, id } from '../../test/support/world.ts'

test('columnLoaded tracks loaded columns and pre-1.18 waiting column blobs', () => {
  const world = emptyWorld()
  assert.equal(columnLoaded(world, { x: 4, z: 4 }), false)
  columnAt(world, 0, 0)
  assert.equal(columnLoaded(world, { x: 4, z: 4 }), true)
  // pre-1.18 column still waiting for blobs is not loaded
  world.waiting.push({ kind: 'column', hashes: ['1'], packet: { x: 0, z: 0, sub_chunk_count: 1, payload: Buffer.alloc(0) } as never })
  assert.equal(columnLoaded(world, { x: 4, z: 4 }), false)
  // request-mode column waiting only for biome blob IS loaded
  world.waiting.length = 0
  world.waiting.push({ kind: 'column', hashes: ['1'], packet: { x: 0, z: 0, sub_chunk_count: -2, highest_subchunk_count: 4, payload: Buffer.alloc(0) } as never })
  assert.equal(columnLoaded(world, { x: 4, z: 4 }), true)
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
