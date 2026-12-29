import assert from 'node:assert/strict'
import { test } from 'node:test'
import { at, walking } from '../../test/support/walking.ts'

/** Nothing but the block that the player stands on, and those at `cells`. */
function islands (...cells: Array<readonly [x: number, up: number, z: number]>) {
  const game = walking('1.21.42', () => undefined), { put } = game
  // the columns are there, and empty
  for (const x of [-16, 0, 16]) for (const z of [-16, 0, 16]) for (const up of [-16, 0, 16]) { put(at(x, z, up), 'stone'); put(at(x, z, up), 'air') }
  for (const [x, up, z] of [[0, 0, 0] as const, ...cells]) put(at(x, z, up), 'stone')
  return game
}

test('over a gap slantwise, up a block and down some', async () => {
  for (const [x, up, z] of [[2, 0, 1], [2, 0, 2], [-3, 0, 2], [3, 0, -3], [-4, 0, -2], [2, 1, 1], [-2, 1, 2], [3, 1, -2], [4, 1, 1], [3, -2, 3], [-5, -1, 1], [5, -2, 0], [0, -3, 4]] as const) {
    const to = at(x, z, up + 1), what = `${x} ${up} ${z}`
    await assert.rejects(islands([x, up, z]).go(to), /There is no way/, what)
    await assert.rejects(islands([x, up, z]).go(to, { jumpGaps: true, sprint: false }), /There is no way/, what)
    assert.deepEqual(await islands([x, up, z]).go(to, { jumpGaps: true }), [x, up + 1, z], what)
  }
})

test('from one to the next', async () => {
  const { go } = islands([3, 0, 2], [5, 1, 5], [8, 1, 3], [11, 0, 6])
  assert.deepEqual(await go(at(11, 6), { jumpGaps: true }), [11, 1, 6])
})

test('not too far, not deeper than it may, and not against a wall', async () => {
  for (const [x, up, z] of [[4, 1, 2], [5, 0, 2], [5, -1, 3], [2, 2, 2], [3, -4, 2]] as const) await assert.rejects(islands([x, up, z]).go(at(x, z, up + 1), { jumpGaps: true }), /There is no way/, `${x} ${up} ${z}`)
  // a block in the way, one over the head, and one where it would stand
  for (const [x, z] of [[2, 1], [3, 2]] as const) await assert.rejects(islands([3, 0, 2], [x, 2, z], [x, 3, z]).go(at(3, 2), { jumpGaps: true }), /There is no way/, `${x} ${z}`)
  await assert.rejects(islands([3, 0, 2], [0, 3, 0]).go(at(3, 2), { jumpGaps: true }), /There is no way/)
})
