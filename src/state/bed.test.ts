import assert from 'node:assert/strict'
import { test } from 'node:test'
import { stateOf } from '../../test/support/fake.ts'
import { besideBed, getUp, lieDown } from './bed.ts'
import type { ClientState } from './state.ts'
import { columnAt, setBlock } from './world.ts'

const HEAD = [[0, 1], [-1, 0], [0, -1], [1, 0]] as const

/** A bed on a floor at y 100, with its foot at 0. */
function bedroom (version: string, direction: 0 | 1 | 2 | 3 = 3) {
  const state = stateOf({}, version), { world, globals: { registry } } = state, id = (name: string) => registry.blocksByName[name]!.defaultState!
  for (const x of [-1, 0]) for (const z of [-1, 0]) columnAt(world, x, z)
  const put = (x: number, y: number, z: number, block: string) => { setBlock(world, { x, y, z }, id(block)) }
  for (let x = -4; x <= 4; x++) for (let z = -4; z <= 4; z++) put(x, 100, z, 'stone')
  const half = (head: 0 | 1) => Number(Object.entries(registry.blockStatesByStateId).find(([, block]) =>
    block?.name.replace('minecraft:', '') === 'bed' && Number(block.states['direction']?.value) === direction && Number(block.states['head_piece_bit']?.value) === head)![0])
  const [dx, dz] = HEAD[direction], head = { x: dx, y: 101, z: dz }, foot = { x: 0, y: 101, z: 0 }
  setBlock(world, foot, half(0))
  setBlock(world, head, half(1))
  return { state, put, head, foot }
}

const from = (state: ClientState, x: number, z: number) => { state.player.metadata.set('bed_enter_position', { x, y: 102.62, z }) }

test('one gets up beside the head, on the side where one has lain down', () => {
  const { state, head, foot } = bedroom('1.26.51')
  assert.deepEqual(besideBed(state, head), { x: 1, y: 101, z: 1 })
  assert.deepEqual(besideBed(state, foot), { x: 1, y: 101, z: 1 })
  from(state, -0.5, 0.418)
  assert.deepEqual(besideBed(state, head), { x: 1, y: 101, z: -1 })
  // to the left and to the right of each bed
  for (const [direction, x, z, right, left] of [[0, 0.9, 1.5, [-1, 1], [1, 1]], [1, -0.5, 0.9, [-1, -1], [-1, 1]], [2, 0.1, -0.5, [1, -1], [-1, -1]], [3, 1.5, 0.1, [1, 1], [1, -1]]] as const) {
    const room = bedroom('1.26.51', direction), at = () => { const { x, z } = besideBed(room.state, room.head)!; return [x, z] }
    assert.deepEqual(at(), right, String(direction))
    from(room.state, x, z)
    assert.deepEqual(at(), left, String(direction))
  }
})

test('a cell has to be free, and one that hurts is the last choice', () => {
  const { state, put, head } = bedroom('1.26.51')
  put(1, 101, 1, 'stone')
  assert.deepEqual(besideBed(state, head), { x: 0, y: 101, z: 1 })
  put(0, 102, 1, 'stone')
  assert.deepEqual(besideBed(state, head), { x: -1, y: 101, z: 1 })
  for (let x = -4; x <= 4; x++) for (let z = -4; z <= 4; z++) if (z || x < 0 || x > 1) put(x, 101, z, 'stone')
  // on the bed itself
  assert.deepEqual(besideBed(state, head), { x: 1, y: 102, z: 0 })
  put(1, 103, 0, 'stone')
  put(0, 103, 0, 'stone')
  assert.equal(besideBed(state, head), undefined)
  put(1, 101, 1, 'fire')
  assert.deepEqual(besideBed(state, head), { x: 1, y: 101, z: 1 })
})

test('until 1.17.10 it is the first free cell around the bed', () => {
  const { state, put, head } = bedroom('1.16.201')
  assert.deepEqual(besideBed(state, head), { x: 0, y: 101, z: -1 })
  for (let x = 0; x <= 2; x++) for (const z of [-1, 1]) put(x, 101, z, 'stone')
  assert.deepEqual(besideBed(state, head), { x: 2, y: 101, z: 0 })
})

test('lying and getting up; who has no place beside the bed, or no bed, gets up above it', () => {
  const { state, state: { player }, put, head } = bedroom('1.26.51')
  getUp(state)
  assert.equal(player.gotUp, false)
  lieDown(state, head)
  assert.deepEqual([player.position, player.bed, player.sleeps, player.sleepSays], [{ x: 1.5, y: 101.90625, z: 0.5 }, head, 1, ['start_sleeping']])
  getUp(state)
  assert.deepEqual([player.position.x, player.position.y.toFixed(3), player.position.z, player.bed, player.gotUp], [1.5, '102.720', 1.5, undefined, true])
  put(1, 101, 0, 'air')
  lieDown(state, head)
  getUp(state)
  assert.deepEqual([player.position.x, player.position.y.toFixed(3), player.position.z], [1.5, '103.720', 0.5])
  assert.equal(besideBed(state, { x: 100, y: 0, z: 0 }), undefined)
})
