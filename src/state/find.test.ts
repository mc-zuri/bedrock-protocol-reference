import assert from 'node:assert/strict'
import { test } from 'node:test'
import { stateOf } from '../../test/support/fake.ts'
import { findBlocks, matcher } from './find.ts'
import { columnAt, setBlock } from './world.ts'

test('a block by its name, with or without its states', () => {
  const log = 'oak_log[pillar_axis=y]'
  assert.deepEqual(['oak_log', log, 'oak', /_log$/, /axis/, (block: string) => block.includes('axis')].map(match => matcher(match)(log)), [true, true, false, true, false, true])
})

test('the nearest first, up to the distance, also where the column begins below 0', () => {
  const { world } = stateOf(), id = (name: string) => world.registry.blocksByName[name]!.defaultState!, around = { x: 0.5, y: 0.5, z: 0.5 }
  const find = (match: Parameters<typeof findBlocks>[1], distance = 10) => findBlocks(world, match, around, distance)
  assert.deepEqual(find('stone'), [])
  const places = [{ x: 5, y: 0, z: 0 }, { x: -1, y: -2, z: 0 }, { x: 0, y: 11, z: 0 }]
  for (const [x, z] of [[0, 0], [-1, 0]] as const) columnAt(world, x, z)
  for (const place of places) setBlock(world, place, id('stone'))
  setBlock(world, { x: 1, y: 0, z: 0 }, id('dirt'))
  assert.deepEqual([find('stone'), find('stone', 11).length, find('bedrock')], [[places[1], places[0]], 3, []])
  assert.equal(find('air', 1).some(({ x, y }) => x === 1 && y === 0), false)
})

test('air also where the column says that nothing else is', () => {
  const { world } = stateOf()
  columnAt(world, 0, 0)
  const find = () => findBlocks(world, 'air', { x: 8, y: 8, z: 8 }, 1).length
  assert.equal(find(), 0)
  world.air.set('0 0', new Set([0]))
  assert.equal(find(), 7)
})
