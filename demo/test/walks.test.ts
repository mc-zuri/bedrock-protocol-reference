import assert from 'node:assert/strict'
import { test } from 'node:test'
import { columnAt, setBlock } from '../../src/state/index.ts'
import { joined } from '../../test/support/fake.ts'
import type { Tell } from '../server/feed.ts'
import { Walks } from '../server/walks.ts'

const OPTIONS = { sprint: true, jumpGaps: false, avoidEntities: false, avoidMobs: false, pourWater: false, dig: false, build: false, openDoors: false, boats: false, fly: false, glide: false, maxDrop: 3 }
/** With the blocks to build with, when it may. */
const ASKED = { ...OPTIONS, build: undefined }
const UP = { x: 0, y: 1, z: 0 }

/** `goto` is the test's own: what it was asked for, and how it ends. */
function walks () {
  const { client } = joined(), { world } = client.state, said: unknown[][] = [], asked: unknown[] = []
  const ends: Array<PromiseWithResolvers<void>> = []
  client.player.goto = (to, { signal, ...options } = {}) => {
    asked.push([to, options])
    const end = Promise.withResolvers<void>()
    signal?.addEventListener('abort', () => { end.reject(new Error('Stopped')) })
    ends.push(end)
    return end.promise
  }
  columnAt(world, 0, 0)
  for (let x = 0; x < 16; x++) setBlock(world, { x, y: 4, z: 0 }, world.registry.blocksByName['stone']!.defaultState!)
  for (const y of [5, 6, 7]) setBlock(world, { x: 9, y, z: 0 }, world.registry.blocksByName['stone']!.defaultState!)
  return { client, asked, ends, said, walks: new Walks(client, ((...args) => { said.push(args) }) as Tell) }
}

test('a click on the ground, a wall or the air goes to where the player can stand', async () => {
  const { asked, ends, walks: going } = walks()
  const click = async (block: { x: number, y: number, z: number }, face: { x: number, y: number, z: number }) => {
    const walk = going.go(block, face, OPTIONS)
    ends.at(-1)!.resolve()
    await walk
    return asked.pop()
  }
  assert.deepEqual(await click({ x: 3, y: 4, z: 0 }, UP), [{ x: 3, y: 5, z: 0 }, ASKED])
  assert.deepEqual(await click({ x: 9, y: 7, z: 0 }, { x: -1, y: 0, z: 0 }), [{ x: 8, y: 5, z: 0 }, ASKED])
  // nothing stands in it, such as grass
  assert.deepEqual(await click({ x: 4, y: 5, z: 0 }, UP), [{ x: 4, y: 5, z: 0 }, ASKED])
})

test('the page hears how it ends: of the last one only', async () => {
  const { client, ends, said, walks: going } = walks(), to = { x: 3, y: 5, z: 0 }, there = { x: 5, y: 5, z: 0 }
  const first = going.go({ x: 3, y: 4, z: 0 }, UP, OPTIONS), second = going.go({ x: 5, y: 4, z: 0 }, UP, OPTIONS)
  ends[1]!.resolve()
  await Promise.all([first, second])
  assert.deepEqual(said.splice(0), [['walk', { state: 'going', to }], ['walk', { state: 'going', to: there }], ['walk', { state: 'there', to: there }]])
  const third = going.go({ x: 3, y: 4, z: 0 }, UP, OPTIONS)
  going.stop()
  await third
  assert.deepEqual(said.splice(0).at(-1), ['walk', { state: 'stopped', to, message: 'Stopped' }])
  const fourth = going.go({ x: 3, y: 4, z: 0 }, UP, OPTIONS)
  ends.at(-1)!.reject(new Error('There is no way'))
  await fourth
  assert.deepEqual(said.splice(0).at(-1), ['walk', { state: 'failed', to, message: 'There is no way' }])
  const step = { ...to, move: 'jump' as const, breaks: [], places: [{ x: 3, y: 4, z: 0 }], opens: [] }
  client.internals.events.tell('pathChange', { path: [step], isComplete: true })
  going.close()
  client.internals.events.tell('pathChange', { path: [], isComplete: false })
  assert.deepEqual(said, [['route', { path: [step], complete: true }]])
})
