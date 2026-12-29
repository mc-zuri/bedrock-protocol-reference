import assert from 'node:assert/strict'
import { test } from 'node:test'
import { at, walking } from '../../test/support/walking.ts'
import { runtimeIdOf, worldOf } from '../../test/support/scene.ts'
import { compound, int, root, string } from '../protocol/nbt.ts'
import { blockKey, type BlockKind } from '../state/world.ts'
import { Clicks } from './clicks.ts'
import { itemLabel, Survey, textOf } from './survey.ts'

const kind = (name: string, states: BlockKind['states'] = {}): BlockKind => ({ name, states })
const DOOR = { direction: 0, door_hinge_bit: 0, open_bit: 0, upper_block_bit: 0 }
/** The cells at 3 3 and up are to have these blocks. */
function surveyed (...blocks: BlockKind[]) {
  const game = walking(), survey = new Survey(game.state.world, blocks.map((block, i) => ({ at: at(3, 3, 1 + i), block, entity: undefined })))
  const set = (up: number, block: BlockKind) => { game.putId(at(3, 3, up), runtimeIdOf(game.state.world, block)!) }
  survey.look()
  return { ...game, survey, set, clicks: new Clicks(game.state.world, survey), states: () => { survey.look(); return survey.tasks.map(task => survey.stateOf(task)) } }
}

test('says of each cell what it takes', () => {
  const { states, set, put } = surveyed(kind('stone'), kind('air'), kind('fence_gate', { direction: 0, in_wall_bit: 0, open_bit: 1 }))
  assert.deepEqual(states(), ['place', 'done', 'place'])
  put(at(3, 3, 1), 'dirt')
  put(at(3, 3, 2), 'dirt')
  set(3, kind('fence_gate', { direction: 0, in_wall_bit: 0, open_bit: 0 }))
  assert.deepEqual(states(), ['dig', 'dig', 'turn'])
  // water comes again
  put(at(3, 3, 1), 'stone')
  put(at(3, 3, 2), 'water')
  assert.deepEqual(states(), ['done', 'done', 'turn'])
})

test('one half of a door alone is left out, and what this version does not have', () => {
  const { survey } = surveyed(kind('wooden_door', DOOR), kind('new_block'), kind('stone'))
  assert.deepEqual([...survey.skipped.values()], ['its other half is not in the building', 'this version has no such block'])
})

test('knows nothing where the server has sent nothing', () => {
  const survey = new Survey(worldOf('1.21.42'), [{ at: { x: 0, y: 0, z: 0 }, block: kind('stone'), entity: undefined }])
  assert.equal(survey.look().length, 1)
  assert.deepEqual([survey.stateOf(survey.tasks[0]!), survey.kindAt({ x: 0, y: 0, z: 0 })], ['unknown', undefined])
  const clicks = new Clicks(worldOf('1.21.42'), survey)
  assert.deepEqual([clicks.opens({ x: 0, y: 0, z: 0 }), clicks.onto({ x: 0.5, y: 3, z: 0.5 }, { x: 0, y: 0, z: 0 })], [false, undefined])
})

test('a bed of another color is another bed', () => {
  const { state: { world }, putId } = walking(), bed = kind('bed', { direction: 0, head_piece_bit: 0, occupied_bit: 0 }), head = kind('bed', { direction: 0, head_piece_bit: 1, occupied_bit: 0 })
  const survey = new Survey(world, [[at(3, 3), bed], [at(3, 4), head]].map(([cell, block]) => ({ at: cell as ReturnType<typeof at>, block: block as BlockKind, entity: { color: int(4) } })))
  const colored = (color: number) => { for (const cell of [at(3, 3), at(3, 4)]) world.blockEntities.set(blockKey(cell), root({ color: int(color) })); return survey.look().length }
  putId(at(3, 3), runtimeIdOf(world, bed)!)
  putId(at(3, 4), runtimeIdOf(world, head)!)
  assert.deepEqual([survey.look().length, colored(4), colored(5)], [0, 0, 2])
  assert.deepEqual([itemLabel(survey.tasks[0]!), itemLabel({ block: bed, entity: undefined })], ['bed[color=4]', 'bed'])
  assert.deepEqual([4, 0].map(metadata => survey.isFor(survey.tasks[0]!)({ name: 'bed', count: 1, metadata, stackId: 0 })), [true, false])
  assert.equal(survey.isFor({ ...survey.tasks[0]!, entity: undefined })({ name: 'bed', count: 1, metadata: 0, stackId: 0 }), true)
})

test('a door waits for its second cell and for its hinge, and sand for what is under it', () => {
  const door = surveyed(kind('wooden_door', DOOR), kind('wooden_door', { ...DOOR, upper_block_bit: 1, door_hinge_bit: 1 })), [task] = door.survey.tasks
  // its hinge comes to the other side when there is a door to its left
  assert.equal(door.clicks.isReady(task!), false)
  // who goes in looks to the east: north is to the left
  door.putId(at(3, 2), runtimeIdOf(door.state.world, kind('wooden_door', DOOR))!)
  assert.equal(door.clicks.isReady(task!), true)
  door.put(at(3, 3, 2), 'stone')
  assert.equal(door.clicks.isReady(task!), false)
  // at the border of what the server has sent, nothing is to its right
  const { state: { world }, putId } = walking(), halves = [DOOR, { ...DOOR, upper_block_bit: 1, door_hinge_bit: 1 }], border = new Survey(world, halves.map((states, i) => ({ at: at(3, 31, 1 + i), block: kind('wooden_door', states), entity: undefined })))
  putId(at(3, 30), runtimeIdOf(world, kind('wooden_door', DOOR))!)
  border.look()
  assert.equal(new Clicks(world, border).isReady(border.tasks[0]!), true)
  const sand = surveyed(kind('air'), kind('sand'))
  sand.put(at(3, 2, 2), 'stone')
  assert.equal(sand.clicks.isReady(sand.survey.tasks[1]!), false)
})

test('near the height of its eyes nobody knows whether a piston looks up', () => {
  const { survey, clicks } = surveyed(kind('piston', { facing_direction: 1 })), [task] = survey.tasks
  assert.equal(clicks.from({ x: 3.5, y: 103, z: 2.4 }, task!), undefined)
  assert.ok(clicks.from({ x: 3.5, y: 103.4, z: 2.6 }, task!))
})

test('reads a sign, also an old one', () => {
  const sign = (entity: Parameters<typeof textOf>[0]['entity']) => textOf({ block: kind('wall_sign'), entity })
  assert.deepEqual([sign({ FrontText: compound({ Text: string('new') }) }), sign({ Text: string('old') }), sign({}), sign(undefined)], ['new', 'old', '', ''])
})
