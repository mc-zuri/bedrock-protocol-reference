import assert from 'node:assert/strict'
import { test } from 'node:test'
import { entityOf } from '../../test/support/fake.ts'
import { at, walking } from '../../test/support/walking.ts'

const mob = (type: string, x: number, z: number, flags = {}) => entityOf(type, 70n, { position: at(x, z), start: at(x, z), metadata: new Map([['flags', flags]]) })

/** Goes 14 blocks to the east, with a mob on the way: gives how near it has come to that. */
async function past (type: string, flags = {}, options: object = { avoidMobs: true }) {
  const { go, state, client } = walking(), one = mob(type, 7.5, 0.5, flags)
  state.entities.set(7n, one)
  let near = Infinity
  assert.deepEqual(await go(at(14, 0), options, () => { near = Math.min(near, client.entities.nearest(type)!.distance) }), [14, 1, 0])
  return near
}

test('it keeps away from mobs that attack, from each kind as far as it takes', async () => {
  assert.ok(await past('zombie', {}, {}) < 1)
  assert.ok(await past('cow') < 1)
  assert.ok(await past('enderman') < 1)
  const [zombie, creeper, enderman] = [await past('zombie'), await past('creeper'), await past('enderman', { angry: true })]
  assert.ok(zombie > 2 && enderman > 2 && creeper > zombie, `${zombie} ${creeper} ${enderman}`)
})

test('it looks for another way when a mob comes near this one, and when it has gone', async () => {
  const { go, state, client } = walking(), one = mob('zombie', 9.5, 12.5)
  state.entities.set(7n, one)
  let near = Infinity
  const ways: number[] = []
  client.events.on('pathChange', ({ path }) => { if (path.length) ways.push(Math.max(...path.map(({ z }) => Math.abs(z)))) })
  await go(at(14, 0), { avoidMobs: true, sprint: false }, tick => {
    if (tick === 12) one.position = at(9.5, 0.5)
    near = Math.min(near, client.entities.nearest('zombie')!.distance)
  })
  assert.ok(near > 2 && ways[0]! < 2 && ways.at(-1)! >= 2, `${near} ${ways.join(' ')}`)
  // and straight on when it is gone
  state.entities.set(7n, mob('zombie', 7.5, 0.5))
  ways.length = 0
  await go(at(0, 0), { avoidMobs: true, sprint: false }, tick => { if (tick === 8) state.entities.delete(7n) })
  assert.ok(ways.length === 2 && ways[1]! < ways[0]!, ways.join(' '))
})

test('it runs from a creeper that is about to blow up, and goes on when it is over', async () => {
  const { go, state, client } = walking(), creeper = mob('creeper', 6.5, 0.5), distances: number[] = []
  state.entities.set(7n, creeper)
  const flags = creeper.metadata.get('flags') as Record<string, boolean>
  assert.deepEqual(await go(at(14, 0), { avoidMobs: true }, tick => {
    if (tick === 15) flags['ignited'] = true
    if (tick >= 15 && tick < 120) distances.push(client.entities.nearest('creeper')!.distance)
    if (tick === 120) state.entities.delete(7n)
  }), [14, 1, 0])
  assert.ok(distances[0]! < 8 && Math.min(...distances.slice(40)) >= 7.9, distances.map(d => d.toFixed(1)).join(' '))
})

test('who can not run from it waits, and goes on then', async () => {
  const { go, state, put } = walking()
  const walls = (name: string) => { for (const [x, z] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) for (const up of [1, 2]) put(at(x, z, up), name) }
  walls('stone')
  state.entities.set(7n, mob('creeper', 3.5, 0.5, { ignited: true }))
  assert.deepEqual(await go(at(8, 0), { avoidMobs: true }, tick => {
    if (tick !== 60) return
    state.entities.delete(7n)
    walls('air')
  }), [8, 1, 0])
})
