import assert from 'node:assert/strict'
import { test } from 'node:test'
import { stepsOf } from './path-steps.ts'
import { at, FLOOR, walking } from '../../test/support/walking.ts'

const cell = (x: number, y = 0) => ({ x: x + 0.5, y, z: 0.5 })

test('a step says how the player gets there, and which blocks change for it', () => {
  const moves = stepsOf(cell(0), [cell(1), cell(2, 1), cell(3, 1.5), cell(4, 0), { ...cell(7), parkour: true }, { ...cell(8), boat: true }, { ...cell(9), fly: true }, { ...cell(10), glide: {} }] as Parameters<typeof stepsOf>[1])
  assert.deepEqual(moves.map(({ move }) => move), ['walk', 'jump', 'walk', 'drop', 'gap', 'boat', 'fly', 'glide'])
  const [step] = stepsOf(cell(0), [{ ...cell(1), toBreak: [{ x: 1, y: 1, z: 0 }], toPlace: [{ x: 0, y: -1, z: 0, dx: 1, dy: 0, dz: 0 }, { x: 1, y: 0, z: 0, useOne: true }] }] as unknown as Parameters<typeof stepsOf>[1])
  assert.deepEqual([step!.breaks, step!.places, step!.opens], [[{ x: 1, y: 1, z: 0 }], [{ x: 1, y: -1, z: 0 }], [{ x: 1, y: 0, z: 0 }]])
})

test('goto tells of the jump up a block', async () => {
  const { go, put, client } = walking(), seen: string[] = []
  put(at(3, 0), 'stone')
  client.events.on('pathChange', ({ path }) => { seen.push(...path.map(({ move, y }) => `${move} ${y - FLOOR}`)) })
  await go(at(3, 0, 2))
  assert.ok(seen.includes('jump 2'), seen.join())
})
