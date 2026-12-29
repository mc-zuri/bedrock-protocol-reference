import assert from 'node:assert/strict'
import { test } from 'node:test'
import { building, crew } from '../../test/support/building.ts'
import { builderOf } from '../../test/support/scene.ts'
import { blockKey } from '../state/world.ts'
import { Board } from './board.ts'
import { Site } from './placement.ts'
import { matches } from './rules.ts'
import type { Structure } from './structure.ts'
import { Stands } from './stands.ts'
import { Survey } from './survey.ts'
import { WayOut } from './way-out.ts'

const at = { x: 4, y: 101, z: 4 }
type Player = ReturnType<typeof building>
const wrong = (game: Player, structure: Structure) => new Site(structure, { at }).parts().filter(({ at: cell, block }) => { const there = game.kindAt(cell); return !matches(block, there) && !(block.name === 'air' && there.name === 'air') }).map(({ at: cell }) => blockKey(cell))

/** Stone around a room, with a way in or not. */
function box (isOpen: boolean): Structure {
  const { fill, take } = builderOf('1.21.42')
  fill({ x: 0, y: 0, z: 0 }, { x: 7, y: 3, z: 4 }, 'stone')
  fill({ x: 1, y: 0, z: 1 }, { x: 6, y: 2, z: 3 }, 'air')
  if (isOpen) fill({ x: 3, y: 0, z: 0 }, { x: 3, y: 1, z: 0 }, 'air')
  return take({ x: 8, y: 4, z: 5 })
}

test('players build together: nobody does what another one does, and the scaffold goes away', async () => {
  const structure = box(true), { count } = structure.materials()[0]!
  for (const [players, late] of [[2, 1], [3, 4]] as const) {
    const game = crew(Array.from({ length: players }, () => ({ stone: 128, dirt: 64 })), late), results = await game.build(structure, { at })
    assert.equal(results.reduce((sum, { placed }) => sum + placed, 0), count)
    assert.ok(results.every(({ placed, skipped, left }) => placed > count / players / 2 && !skipped.length && !left.length), JSON.stringify(results))
    for (const player of game.players) assert.deepEqual([wrong(player, structure), player.client.problems], [[], []])
  }
})

test('nobody closes a room from inside, and what stays in there is told', async () => {
  const structure = box(false), game = building({ stone: 192, dirt: 64 }), { skipped, left } = await game.build(structure, { at }), { x, z } = game.client.player.position
  assert.deepEqual(skipped, [])
  assert.deepEqual(wrong(game, structure), left.map(blockKey))
  assert.ok(x < at.x || x > at.x + 8 || z < at.z || z > at.z + 5, `the player is out: ${x} ${z}`)
})

test('together they have what it takes, and take it out of a chest one after the other', async () => {
  const structure = box(true), { count } = structure.materials()[0]!, half = Math.ceil(count / 2) + 6
  const poor = crew([{ stone: 10, dirt: 64 }, { stone: 10, dirt: 64 }])
  await assert.rejects(poor.build(structure, { at }), { name: 'MissingItemsError', missing: [{ name: 'stone', items: ['stone'], count: count - 20 }] })
  const own = await crew([{ stone: half, dirt: 64 }, { stone: half, dirt: 64 }]).build(structure, { at })
  assert.equal(own.reduce((sum, { placed }) => sum + placed, 0), count)
  const game = crew([{ dirt: 64, stone: 2 }, { dirt: 64, stone: 2 }]), chest = { x: -3, y: 101, z: 0 }
  for (const player of game.players) {
    player.put(chest, 'chest')
    player.chests.set(blockKey(chest), { stone: 64, cobblestone: 1 })
  }
  const got = await game.build(structure, { at, chests: [chest] })
  assert.equal(got.reduce((sum, { placed }) => sum + placed, 0), count)
})

test('the board: cells, chests and where the others are', () => {
  const board = new Board(), game = building({ stone: 3 }), other = building({ stone: 4 }), [one, two] = [{}, {}]
  board.join(one, game.client)
  board.join(two, other.client)
  for (const key of ['a', 'b', 'b', 'c', 'd']) board.claim(one, key)
  assert.deepEqual([['a', 'b', 'c', 'd'].map(key => board.isTaken(two, key)), board.isTaken(one, 'd')], [[false, true, true, true], false])
  board.enter(one, 'finished')
  assert.deepEqual([board.isTaken(two, 'd'), board.isEach(two, 'finished'), board.isEach(one, 'finished')], [false, true, false])
  assert.deepEqual([board.open(one, 'chest'), board.open(two, 'chest')], [true, false])
  board.close(one)
  assert.equal(board.open(two, 'chest'), true)
  const feet = { x: 0, y: 101, z: 0 }
  assert.deepEqual([feet, { ...feet, y: 100 }, { ...feet, x: 1 }].map(cell => [board.isOccupied(one, cell), board.isOccupied(one, cell, true)]), [[true, false], [false, true], [false, false]])
  assert.deepEqual([board.cellsOf(one), board.count(({ name }) => name === 'stone'), board.size, board.indexOf(two)], [[feet], 7, 2, 1])
  board.leave(one)
  assert.equal(board.size, 1)
})

test('each has a part along the longer side', () => {
  const { state: { world } } = building({}), stone = { name: 'stone', states: {} }
  const shares = (axis: 'x' | 'z') => { const cells = [0, 1, 2, 3].map(i => ({ ...at, [axis]: at[axis] + i })), survey = new Survey(world, cells.map(cell => ({ at: cell, block: stone, entity: undefined }))); return [...cells, { ...at, [axis]: 30 }].map(cell => survey.shareAt(cell)) }
  assert.deepEqual([shares('x'), shares('z')], [[0, 0.25, 0.5, 0.75, 0.75], [0, 0.25, 0.5, 0.75, 0.75]])
})

test('a way out goes through doors, over scaffold and up, and not through what is closed', () => {
  const { state: { world } } = building({}), corner = { x: 4, y: 101, z: 4 }, air = { name: 'air', states: {} }
  const cells = [0, 1, 2].flatMap(x => [0, 1, 2, 3].flatMap(y => [0, 1, 2].map(z => ({ x: corner.x + x, y: corner.y + y, z: corner.z + z }))))
  const survey = new Survey(world, cells.map(cell => ({ at: cell, block: air, entity: undefined }))), way = new WayOut(world, survey), inside = { x: 5, y: 101, z: 5 }, hole = { x: 5, y: 103, z: 5 }
  assert.equal(way.isOpen(inside, {}), true)
  for (const cell of cells) if (cell.x !== 5 || cell.z !== 5 || cell.y > 103) world.columns.get('0 0')!.setBlockStateId({ x: cell.x, y: cell.y, z: cell.z, l: 0 } as never, world.registry.blocksByName['stone']!.defaultState!)
  assert.deepEqual([way.isOpen(inside, {}), way.isOpen(inside, { to: { ...inside, y: 102 } })], [false, true])
  const put = (cell: typeof inside, name: string) => { world.columns.get('0 0')!.setBlockStateId({ ...cell, l: 0 } as never, world.registry.blocksByName[name]!.defaultState!) }
  put({ x: 5, y: 104, z: 5 }, 'air')
  assert.deepEqual([way.isOpen(inside, {}), way.isOpen(inside, { closed: hole })], [true, false])
  put({ x: 5, y: 104, z: 5 }, 'dirt')
  survey.scaffold.set('5 104 5', { x: 5, y: 104, z: 5 })
  assert.equal(way.isOpen(inside, {}), true)
  assert.equal(way.isInside(inside), true)
  assert.equal(new Stands(world, survey).standIn([{ x: 5, y: 120, z: 5 }]), undefined)
  assert.deepEqual(way.around({ x: 4, y: 101, z: 5 })[0], { x: 3, y: 101, z: 5 })
})
