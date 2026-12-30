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

test('who has nothing for a pillar does not close the last wall around itself', async () => {
  const { fill, take } = builderOf('1.21.42')
  fill({ x: 0, y: 0, z: 0 }, { x: 2, y: 2, z: 2 }, 'stone')
  fill({ x: 1, y: 0, z: 1 }, { x: 1, y: 1, z: 1 }, 'air')
  const structure = take({ x: 3, y: 3, z: 3 }), game = building({ stone: 25 })
  // all walls but one side, and no roof yet
  for (const { at: cell, block } of new Site(structure, { at }).parts()) if (block.name !== 'air' && cell.y < at.y + 2 && (cell.x !== at.x + 1 || cell.z !== at.z)) game.set(cell, block)
  game.connection.receive('move_player', { runtime_id: game.state.player.entityId, position: { x: 5.5, y: 102.62001, z: 5.5 }, pitch: 0, yaw: 0, head_yaw: 0, mode: 'teleport', on_ground: true, ridden_runtime_id: 0, tick: 0n } as never)
  const { placed, skipped } = await game.build(structure, { at, ticks: 2000 }), { position } = game.client.player
  // the roof takes a scaffold
  assert.deepEqual([placed, skipped.length, skipped.every(({ position: { y } }) => y === at.y + 2)], [2, 9, true])
  assert.ok(position.z < at.z, `the player is out: ${position.z}`)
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
  for (const key of 'abbcdefghi'.split('')) board.claim(one, key)
  assert.deepEqual([['a', 'b', 'c', 'i'].map(key => board.isTaken(two, key)), board.isTaken(one, 'i')], [[false, true, true, true], false])
  board.enter(one, 'finished')
  assert.deepEqual([board.isTaken(two, 'i'), board.isEach(two, 'finished'), board.isEach(one, 'finished')], [false, true, false])
  assert.deepEqual([board.open(one, 'chest'), board.open(two, 'chest')], [true, false])
  board.close(one)
  assert.equal(board.open(two, 'chest'), true)
  const feet = { x: 0, y: 101, z: 0 }
  assert.deepEqual([feet, { ...feet, y: 100 }, { ...feet, x: 1 }].map(cell => [board.isOccupied(one, cell), board.isOccupied(one, cell, true)]), [[true, false], [false, true], [false, false]])
  assert.deepEqual([board.cellsOf(one).map(({ cell }) => cell), board.count(({ name }) => name === 'stone'), board.size, board.indexOf(two)], [[feet], 7, 2, 1])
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
  assert.deepEqual([0, 1, 2, 3].map(climbs => way.isOpen(inside, { climbs })), [false, false, false, true])
  put({ x: 5, y: 104, z: 5 }, 'dirt')
  survey.scaffold.set('5 104 5', { x: 5, y: 104, z: 5 })
  assert.equal(way.isOpen(inside, {}), true)
  assert.equal(way.isInside(inside), true)
  assert.equal(new Stands(world, survey).standIn([{ x: 5, y: 120, z: 5 }]), undefined)
  assert.deepEqual(way.around({ x: 4, y: 101, z: 5 })[0], { x: 3, y: 101, z: 5 })
})

test('from a roof it falls further than usual to take scaffold away on the floor under it, whose door is above the ground', async () => {
  const { fill, take } = builderOf('1.21.42')
  fill({ x: 0, y: 0, z: 0 }, { x: 7, y: 6, z: 5 }, 'stone')
  fill({ x: 1, y: 4, z: 1 }, { x: 6, y: 5, z: 4 }, 'air')
  fill({ x: 5, y: 4, z: 0 }, { x: 5, y: 5, z: 0 }, 'air')
  const structure = take({ x: 8, y: 7, z: 6 }), game = building({ stone: 64, dirt: 62 }), { state: { player }, connection } = game, scaffold = { x: 6, y: 105, z: 8 }
  for (const { at: cell, block } of new Site(structure, { at }).parts()) if (block.name !== 'air') game.set(cell, block)
  game.set(scaffold, { name: 'dirt', states: {} })
  connection.receive('move_player', { runtime_id: player.entityId, position: { x: 10.5, y: 109.62001, z: 7.5 }, pitch: 0, yaw: 0, head_yaw: 0, mode: 'teleport', on_ground: true, ridden_runtime_id: 0, tick: 0n } as never)
  assert.deepEqual([await game.build(structure, { at, left: [scaffold] }), game.kindAt(scaffold).name], [{ placed: 0, broken: 0, skipped: [], left: [] }, 'air'])
})

test('who has nothing to do steps off the scaffold that another one needs', async () => {
  const structure = box(true), left = [{ x: 7, y: 101, z: 2 }, { x: 7, y: 102, z: 2 }], game = crew([{ stone: 128, dirt: 64 }, { stone: 128, dirt: 64 }])
  for (const { set } of game.players) {
    for (const { at: cell, block } of new Site(structure, { at }).parts()) if (block.name !== 'air') set(cell, block)
    for (const cell of left) set(cell, { name: 'dirt', states: {} })
  }
  const { client, connection, state } = game.players[1]!
  connection.receive('move_player', { runtime_id: state.player.entityId, position: { x: 7.5, y: 104.62001, z: 2.5 }, pitch: 0, yaw: 0, head_yaw: 0, mode: 'teleport', on_ground: true, ridden_runtime_id: 0, tick: 0n } as never)
  const results = await game.build(structure, { at, left })
  assert.deepEqual([results.flatMap(({ left: stays }) => stays), game.players[0]!.kindAt(left[0]!).name, client.player.position.y < 101.1], [[], 'air', true])
})

test('the board: who waits gives its cells up, and steps that lead nowhere come to an end', async () => {
  const board = new Board(), one = {}, two = {}, { client } = building({}), steps = (who: object, most: number) => { let count = 0; while (count < most && board.goesOn(who, 3, 2)) count++; return count }
  board.join(one, client)
  board.join(two, client)
  board.claim(one, 'a')
  const rest = Promise.withResolvers<void>(), waits = board.rest(one, () => rest.promise)
  assert.equal(board.isTaken(two, 'a'), true)
  // while one waits the other one's steps count, and its own do not
  assert.deepEqual([steps(one, 2000), steps(two, 2000)], [2000, 499])
  assert.deepEqual([board.goesOn(two, 3, 1), board.goesOn(two, 2, 9), steps(two, 2000)], [true, true, 499])
  rest.resolve()
  await waits
  assert.equal(board.isTaken(two, 'a'), false)
})

test('players who get nowhere stop, and say what is missing', async t => {
  const structure = box(true), stone = structure.materials()[0]!.count
  t.mock.method(Board.prototype, 'goesOn', () => false)
  const { skipped, left } = await building({ stone: 128, dirt: 64 }).build(structure, { at })
  assert.deepEqual([skipped.length, skipped[0]!.why, left], [stone, 'the players are in each other\'s way', []])
})

test('a player that is stuck right under a roof takes away the scaffold it stands on, and nobody waits for the cell that its head is in', async () => {
  const { fill, take } = builderOf('1.21.42')
  fill({ x: 0, y: 0, z: 0 }, { x: 11, y: 6, z: 5 }, 'stone')
  for (const y of [0, 4]) fill({ x: 1, y, z: 1 }, { x: 10, y: y ? 5 : 2, z: 4 }, 'air')
  for (const door of [{ x: 3, y: 0, z: 0 }, { x: 8, y: 0, z: 5 }, { x: 8, y: 4, z: 0 }]) fill(door, { ...door, y: door.y + 1 }, 'air')
  // found with this delay, and this place of the second player
  const structure = take({ x: 12, y: 7, z: 6 }), { players, build } = crew([{ stone: 209, dirt: 64 }, { stone: 209, dirt: 64 }], 2), { connection, state: { player } } = players[1]!
  connection.receive('move_player', { runtime_id: player.entityId, position: { x: 9.5, y: 102.62001, z: 1.5 }, pitch: 0, yaw: 0, head_yaw: 0, mode: 'teleport', on_ground: true, ridden_runtime_id: 0, tick: 0n } as never)
  const results = await build(structure, { at, ticks: 4000 })
  assert.deepEqual([results.reduce((sum, { placed }) => sum + placed, 0), results.flatMap(({ skipped, left }) => [...skipped, ...left])], [298, []])
  for (const one of players) assert.deepEqual(wrong(one, structure), [])
})

test('it waits for a cell of the scaffold that another player is busy with', async () => {
  const { fill, take } = builderOf('1.21.42'), board = new Board(), other = {}, game = building({ stone: 2, dirt: 8 })
  fill({ x: 0, y: 1, z: 0 }, { x: 0, y: 1, z: 0 }, 'stone')
  board.join(other, building({}).client)
  board.claim(other, blockKey(at))
  board.enter(other, 'cleaning')
  let before = -1
  const result = await game.build(take({ x: 1, y: 2, z: 1 }), { at, board }, tick => {
    if (tick !== 40) return
    before = game.placed.length
    board.leave(other)
  })
  assert.deepEqual([before, result], [0, { placed: 1, broken: 0, skipped: [], left: [] }])
})
