import assert from 'node:assert/strict'
import { test } from 'node:test'
import { entityOf } from '../../test/support/fake.ts'
import { at, FLOOR, walking } from '../../test/support/walking.ts'

const PIG = 7n

/** The player follows a pig, which `moves` in each tick; the ticks go on until it is gone. */
function following (moves: (tick: number) => { x: number, z: number }, options?: object) {
  const game = walking(), { client, client: { player, state }, clock } = game, pig = entityOf('pig', 70n)
  const put = (tick: number) => { const { x, z } = moves(tick); pig.position = { x, y: FLOOR + 1, z } }
  put(0)
  state.entities.set(PIG, pig)
  let ended: string | undefined
  const going = player.follow(PIG, options).then(() => { ended = 'gone' }, (error: Error) => { ended = error.message })
  const far = () => Math.hypot(player.position.x - pig.position.x, player.position.z - pig.position.z)
  let now = 0
  const run = async (ticks: number, each: () => void = () => {}) => {
    for (let i = 0; i < ticks && !ended; i++) { put(now++); each(); await new Promise(setImmediate); await clock.tick() }
  }
  return { ...game, client, pig, going, run, far, ended: () => ended }
}

test('it goes after an entity, stays near it, and stops when that is gone', async () => {
  const { run, far, state, going, ended, client } = following(tick => ({ x: 4.5 + Math.min(tick, 120) * 0.1, z: 0.5 + Math.max(0, Math.min(tick, 220) - 120) * 0.1 }))
  let furthest = 0
  await run(40)
  await run(180, () => { furthest = Math.max(furthest, far()) })
  assert.ok(furthest < 5.5, `${furthest}`)
  await run(60)
  assert.ok(far() < 3.5, `${far()}`)
  // it stands there, and is not stuck
  const { x, z } = client.player.position
  await run(200)
  assert.deepEqual([client.player.position.x, client.player.position.z, ended()], [x, z, undefined])
  state.entities.delete(PIG)
  await run(3)
  await going
  assert.deepEqual([ended(), Object.values(state.input.held).some(Boolean), client.problems], ['gone', false, []])
})

test('a step aside of who is reached is followed too', async () => {
  let x = 6.5
  const { run, far, pig, going, ended } = following(() => ({ x, z: 0.5 }), { range: 1 })
  await run(80)
  assert.ok(far() < 2.1, `${far()}`)
  x = 8.4
  await run(60)
  assert.ok(far() < 2.1, `${far()}`)
  // it dies
  pig.dying = true as never
  await run(3)
  await going
  assert.equal(ended(), 'gone')
})

test('where there is no way it waits for one', async () => {
  const stops = new AbortController(), { run, far, put, going, ended } = following(() => ({ x: 8.5, z: 0.5 }), { signal: stops.signal })
  for (let z = -16; z < 32; z++) for (const up of [1, 2, 3]) put(at(4, z, up), 'stone')
  await run(100)
  assert.ok(far() > 3 && !ended(), `${far()} ${ended()}`)
  for (const up of [1, 2, 3]) put(at(4, 0, up), 'air')
  await run(120)
  assert.ok(far() < 3.5, `${far()}`)
  stops.abort()
  await going
  assert.match(ended()!, /stopped|abort|cancel/i)
})

test('nobody follows who is not there', async () => {
  const { client } = walking()
  await assert.rejects(client.player.follow(99n), { code: 'not_possible', message: /no entity 99/ })
})
