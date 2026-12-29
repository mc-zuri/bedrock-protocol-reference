import assert from 'node:assert/strict'
import { suite, test } from 'node:test'
import { builderOf, scene } from '../../test/support/scene.ts'
import type { BlockKind } from '../state/world.ts'
import { Site, type Placement } from './placement.ts'
import { gives } from './rules.ts'
import type { Side } from './directions.ts'
import type { Structure } from './structure.ts'

const at = { x: 10, y: 60, z: 20 }
/** One block of a version, as it is when its building is turned. */
function turned (version: string, name: string, states: BlockKind['states'], placement: Omit<Placement, 'at'>): BlockKind['states'] {
  const { put, take } = builderOf(version)
  put({ x: 0, y: 0, z: 0 }, name, { more: states })
  return new Site(take({ x: 1, y: 1, z: 1 }), { at, ...placement }).parts()[0]!.block.states
}

test('a building goes to its lowest corner, whichever way it is turned', () => {
  const { put, take } = builderOf('1.21.42')
  put({ x: 0, y: 0, z: 0 }, 'gold_block')
  put({ x: 1, y: 0, z: 2 }, 'iron_block')
  const structure = take({ x: 2, y: 1, z: 3 }), where = (placement: Omit<Placement, 'at'>) => {
    const parts = new Site(structure, { at, ...placement }).parts(), of = (name: string) => { const { at: { x, z } } = parts.find(({ block }) => block.name === name)!; return `${x - at.x} ${z - at.z}` }
    assert.equal(parts.length, 6)
    return [of('gold_block'), of('iron_block')]
  }
  assert.deepEqual([where({}), where({ turns: 1 }), where({ turns: 2 }), where({ turns: 3 })], [['0 0', '1 2'], ['2 0', '0 1'], ['1 2', '0 0'], ['0 1', '2 0']])
  assert.deepEqual([where({ mirror: true }), where({ mirror: true, turns: 1 })], [['1 0', '0 2'], ['2 1', '0 0']])
})

suite('a turned block is what the same click gives from the turned side', () => {
  for (const version of ['1.16.201', '1.21.42', '1.26.70']) test(version, () => {
    const structure = scene(version), as = new Site(structure, { at }).parts(), quarter = new Site(structure, { at, turns: 1 }).parts()
    const round = (side: number) => ([0, 1, 5, 4, 2, 3] as const)[side as 0], where = new Map(quarter.map(part => [`${part.at.x} ${part.at.y} ${part.at.z}`, part]))
    for (const { at: cell, block } of as) {
      const other = where.get(`${at.x + structure.size.z - 1 - (cell.z - at.z)} ${cell.y} ${at.z + cell.x - at.x}`)!
      assert.equal(other.block.name, block.name)
      for (const face of [0, 1, 2, 3, 4, 5] as const) for (const look of [2, 3, 4, 5] as const) for (const high of [false, true]) {
        const click = { face, look, towards: (look ^ 1) as Side, high, yaw: 0 }
        assert.equal(gives(other.block, { ...click, face: round(face), look: round(look) as Side, towards: round(click.towards), yaw: 90 }), gives(block, click), `${JSON.stringify(block)} ${JSON.stringify(other.block)}`)
      }
    }
  })
})

test('rails, levers and signs turn too', () => {
  const rail = (rail_direction: number, placement: Omit<Placement, 'at'>) => turned('1.21.42', 'rail', { rail_direction }, placement)['rail_direction']
  // straight, up to the east, and a bend from the south to the east
  assert.deepEqual([0, 2, 6].map(way => [rail(way, { turns: 1 }), rail(way, { turns: 2 }), rail(way, { mirror: true })]), [[1, 0, 0], [5, 3, 3], [7, 8, 7]])
  const lever = (lever_direction: string, placement: Omit<Placement, 'at'>) => turned('1.21.42', 'lever', { lever_direction }, placement)['lever_direction']
  assert.deepEqual([lever('up_east_west', { turns: 1 }), lever('up_east_west', { turns: 2 }), lever('east', { turns: 1 })], ['up_north_south', 'up_east_west', 'south'])
  const sign = (placement: Omit<Placement, 'at'>) => turned('1.21.42', 'standing_sign', { ground_sign_direction: 3 }, placement)['ground_sign_direction']
  assert.deepEqual([sign({ turns: 1 }), sign({ mirror: true })], [7, 13])
})

test('where a building says nothing, nothing is built', () => {
  const structure = { size: { x: 2, y: 1, z: 1 }, at: ({ x }: { x: number }) => x ? { block: { name: 'stone', states: {} }, entity: undefined } : undefined } as unknown as Structure
  assert.deepEqual(new Site(structure, { at }).parts().map(part => part.at.x), [11])
})

test('a mirror puts the hinge of a door on its other side', () => {
  const door = (placement: Omit<Placement, 'at'>) => { const states = turned('1.21.42', 'wooden_door', { direction: 0, door_hinge_bit: 1 }, placement); return [states['direction'], states['door_hinge_bit']] }
  assert.deepEqual([door({}), door({ turns: 1 }), door({ mirror: true })], [[0, 1], [1, 1], [2, 0]])
})

test('what has no side stays as it is', () => {
  assert.equal(turned('1.21.42', 'torch', { torch_facing_direction: 'unknown' }, { turns: 1 })['torch_facing_direction'], 'unknown')
  assert.deepEqual([turned('1.21.42', 'oak_log', { pillar_axis: 'y' }, { turns: 1 })['pillar_axis'], turned('1.21.42', 'oak_log', { pillar_axis: 'x' }, { turns: 2 })['pillar_axis']], ['y', 'x'])
  assert.equal(turned('1.21.42', 'amethyst_cluster', { 'minecraft:block_face': 'up' }, { turns: 1 })['minecraft:block_face'], 'up')
})
