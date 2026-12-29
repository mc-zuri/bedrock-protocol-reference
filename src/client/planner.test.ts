import assert from 'node:assert/strict'
import { test } from 'node:test'
import { at, walking } from '../../test/support/walking.ts'
import { columnAt } from '../state/world.ts'

type Game = ReturnType<typeof walking>

/** The server sends the columns that come within `far` of the player, each with a floor. */
function sending ({ put, client, state }: Game, far = 40, last = Infinity) {
  const sent = new Set<number>([-1, 0, 1])
  return () => {
    const { x } = client.player.position
    for (let column = 2; column * 16 < x + far && column <= last; column++) {
      if (sent.has(column)) continue
      sent.add(column)
      for (let z = -1; z < 2; z++) columnAt(state.world, column, z)
      for (let dx = 0; dx < 16; dx++) for (let z = -16; z < 32; z++) put(at(column * 16 + dx, z, 0), 'stone')
    }
  }
}

/** How often it stands on the way, after the start and before the end. */
function halts ({ client }: Game, to: number) {
  let last = client.player.position.x, count = 0
  return { each: () => { const { x } = client.player.position; if (x > 3 && x < to - 3 && x - last < 0.02) count++; last = x }, get count () { return count } }
}

test('beyond what the server has sent it goes in parts, and does not stop between them', async () => {
  const game = walking(), send = sending(game), stops = halts(game, 150), parts: boolean[] = []
  game.client.events.on('pathChange', ({ path, isComplete }) => { if (path.length) parts.push(isComplete) })
  assert.deepEqual(await game.go(at(150, 5), {}, () => { send(); stops.each() }), [150, 1, 5])
  assert.ok(parts.length > 2 && !parts[0] && parts.at(-1), parts.join(' '))
  assert.equal(stops.count, 0)
})

test('where the server sends no more it says so', async () => {
  const game = walking(), send = sending(game, 40, 5)
  await assert.rejects(game.go(at(150, 0), {}, send), { code: 'not_possible', message: 'There is no way to 150 101 0 in the world that the server has sent' })
  assert.ok(game.client.player.position.x > 90, 'it has gone as far as there is')
})

test('what comes late is waited for', async () => {
  const game = walking(), send = sending(game)
  let late = 0
  assert.deepEqual(await game.go(at(70, 0), {}, () => { if (game.client.player.position.x > 30 && ++late > 60) send() }), [70, 1, 0])
})

test('it sets off before a long search is over, and finds the way out of a dead end', async () => {
  const game = walking(), { put, client } = game
  for (let x = 2; x < 9; x++) sending(game, 1000, x)()
  // a pocket that is open to the west: the way is around it
  for (let i = -16; i < 30; i++) for (const up of [1, 2]) put(at(100, i, up), 'stone')
  for (let x = 20; x <= 100; x++) for (const up of [1, 2]) put(at(x, 29, up), 'stone')
  let started: number | undefined
  assert.deepEqual(await game.go(at(120, 0), {}, tick => { if (client.player.position.x > 2) started ??= tick }), [120, 1, 0])
  assert.ok(started! < 40, `${started}`)
})

test('a change on the way, and a goal that it can not get to', async () => {
  const game = walking(), send = sending(game, 1000, 9), { put, update, client } = game
  send()
  let changed = false
  assert.deepEqual(await game.go(at(130, 0), {}, () => {
    if (changed || client.player.position.x < 50) return
    changed = true
    for (let z = -3; z < 4; z++) for (const up of [1, 2]) update(at(56, z, up), 'stone')
  }), [130, 1, 0])
  for (const up of [1, 2]) for (const [x, z] of [[9, 0], [11, 0], [10, 1], [10, -1]] as const) put(at(x, z, up), 'stone')
  put(at(10, 0, 3), 'stone')
  await assert.rejects(game.go(at(10, 0)), /^ActionError: There is no way to 10 101 0$|There is no way to 10 101 0$|too long/)
})
