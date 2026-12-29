import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Dimension } from '../../src/index.ts'
import { columnAt, setBlock, type WorldState } from '../../src/state/index.ts'
import { joined } from '../../test/support/fake.ts'
import { mapOf } from '../server/map.ts'

const put = (world: WorldState, x: number, y: number, z: number, name: string) => { setBlock(world, { x, y, z }, world.registry.blocksByName[name]!.defaultState!) }
/** The highest block at a place of the first column. */
function top (world: WorldState, x: number, z: number) {
  const { names, tops, heights } = mapOf(world, 0, 0)!, i = x | z << 4
  return [names[tops[i]!], heights[i]]
}

test('the map has the highest block of each place', () => {
  const { client: { state: { world } } } = joined()
  assert.equal(mapOf(world, 0, 0), undefined)
  columnAt(world, 0, 0)
  put(world, 1, 3, 2, 'stone')
  put(world, 1, 40, 2, 'dirt')
  put(world, 3, 3, 2, 'stone')
  assert.deepEqual([top(world, 1, 2), top(world, 3, 2), top(world, 2, 1)], [['dirt', 40], ['stone', 3], [undefined, 0]])
})

test('in the nether it is what is under the roof', () => {
  const { client: { state: { world } } } = joined()
  columnAt(world, 0, 0)
  world.dimension = Dimension.Nether
  for (const y of [127, 126, 30]) put(world, 1, y, 2, y === 30 ? 'netherrack' : 'bedrock')
  put(world, 2, 127, 2, 'bedrock')
  assert.deepEqual(top(world, 1, 2), ['netherrack', 30])
  assert.deepEqual(top(world, 2, 2), [undefined, 0])
})
