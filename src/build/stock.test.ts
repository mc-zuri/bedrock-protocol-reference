import assert from 'node:assert/strict'
import { test } from 'node:test'
import { building } from '../../test/support/building.ts'
import { builderOf } from '../../test/support/scene.ts'
import type { Walker } from '../client/walking.ts'
import { Site } from './placement.ts'
import { Board } from './board.ts'
import { Stock } from './stock.ts'
import { Survey } from './survey.ts'
import { blockKey } from '../state/world.ts'

const at = { x: 3, y: 101, z: 3 }
/** A row of blocks. */
function row (...names: string[]) {
  const { put, take } = builderOf('1.21.42')
  for (const [x, name] of names.entries()) put({ x, y: 0, z: 0 }, name)
  return take({ x: names.length, y: 1, z: 1 })
}

test('gets out of the chests what it needs, from the next one what the first has not', async () => {
  const game = building({ cobblestone: 1 }), near = { x: -2, y: 101, z: 0 }, far = { x: -6, y: 101, z: 0 }
  for (const [chest, inside] of [[near, { stone: 1, dirt: 5 }], [far, { stone: 64, oak_planks: 1, dirt: 5 }]] as const) { game.put(chest, 'chest'); game.chests.set(blockKey(chest), inside) }
  const { skipped, placed } = await game.build(row('stone', 'oak_planks', 'stone', 'cobblestone'), { at, chests: [near, far] })
  assert.deepEqual([skipped, placed, game.client.inventory.count('stone'), game.client.inventory.count('dirt')], [[], 4, 0, 0])
})

test('says what is still missing when the chests have no more, and has built the rest', async () => {
  const game = building({}), chest = { x: -2, y: 101, z: 0 }
  game.put(chest, 'chest')
  game.chests.set(blockKey(chest), { stone: 1 })
  await assert.rejects(game.build(row('stone', 'oak_planks', 'stone'), { at, chests: [chest] }), { name: 'MissingItemsError', missing: [{ name: 'oak_planks', items: ['oak_planks'], count: 1 }, { name: 'stone', items: ['stone'], count: 1 }] })
  assert.equal(game.placed.length, 1)
})

test('leaves a chest that nobody gets to, or that does not open', async () => {
  const game = building({}), shut = { x: -2, y: 101, z: 0 }, walled = { x: 8, y: 101, z: 8 }
  for (const chest of [shut, walled]) game.put(chest, 'chest')
  for (const x of [-6, -5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5, 6]) for (const z of [-6, 6]) for (const y of [1, 2, 3]) { game.put({ x: 8 + x, y: 100 + y, z: 8 + z }, 'stone'); game.put({ x: 8 + z, y: 100 + y, z: 8 + x }, 'stone') }
  await assert.rejects(game.build(row('stone'), { at: { x: -4, y: 101, z: 3 }, chests: [shut, walled] }), { name: 'MissingItemsError' })
})

test('a stop ends it at a chest too', async () => {
  const game = building({}), chest = { x: -6, y: 101, z: 0 }, stop = new AbortController()
  game.put(chest, 'chest')
  await assert.rejects(game.build(row('stone'), { at, chests: [chest], signal: stop.signal }, tick => { if (tick === 5) stop.abort() }), { code: 'cancelled' })
})

test('picks up what lies there, but not what nobody gets', async () => {
  const structure = row('stone', 'cobblestone'), game = building({ stone: 1, cobblestone: 1 }), item = [...game.state.inventory.slots.entries()]
  let gone = false
  const { skipped } = await game.build(structure, { at }, () => {
    // somebody takes both, and throws them away
    if (gone || !game.placed.length) return
    gone = true
    game.update(at, 'air')
    game.state.inventory.apply(item.map(([slot]) => [slot, undefined]))
    game.drop(20n, 'stone', { x: 1, y: 101, z: 6 })
    game.drop(21n, 'cobblestone', { x: 9, y: 120, z: 6 })
    game.drop(22n, 'cobblestone', { x: 2, y: 101, z: 7 })
  })
  assert.deepEqual([skipped, game.placed.length], [[], 3])
})

test('a stop ends that too', async () => {
  const game = building({ stone: 1 }), stop = new AbortController()
  await assert.rejects(game.build(row('stone'), { at, signal: stop.signal }, tick => {
    if (tick === 0) { game.state.inventory.slots.clear(); game.drop(20n, 'stone', { x: 1, y: 101, z: 10 }) }
    if (tick === 40) stop.abort()
  }), { code: 'cancelled' })
})

test('the second slab is one item, and nothing is got where there is nothing', async () => {
  const game = building({}), chest = { x: -2, y: 101, z: 0 }
  game.put(chest, 'chest')
  game.chests.set(blockKey(chest), { oak_slab: 4 })
  game.update(at, 'oak_slab')
  assert.deepEqual([(await game.build(row('oak_double_slab'), { at, chests: [chest] })).placed, game.client.inventory.count('oak_slab')], [1, 0])
  const survey = new Survey(game.state.world, new Site(row('stone'), { at }).parts())
  const board = new Board(), who = {}
  board.join(who, game.client)
  await new Stock(game.client, {} as Walker, survey, [], board, who).get(survey.tasks[0]!, {})
  // another player has it open
  const other = {}
  board.join(other, building({}).client)
  board.open(other, blockKey(chest))
  const waiting = new Stock(game.client, {} as Walker, survey, [chest], board, who).get(survey.tasks[0]!, {})
  await game.clock.tick(10)
  await waiting
})

test('gives up on what it does not get from the ground', async () => {
  const game = building({ stone: 1 })
  let gone = false
  await assert.rejects(game.build(row('stone', 'stone'), { at }), { name: 'MissingItemsError' })
  await assert.rejects(game.build(row('stone'), { at }, () => {
    if (gone) return
    gone = true
    game.state.inventory.slots.clear()
    game.drop(21n, 'stone', { x: 1, y: 108, z: 6 })
  }), { name: 'MissingItemsError' })
})
