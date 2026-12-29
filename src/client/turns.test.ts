import assert from 'node:assert/strict'
import { test } from 'node:test'
import { ActionError } from '../errors.ts'
import { Turns } from './turns.ts'
import { WaitQueue, type Wait } from './waiter.ts'

function player () {
  const waiters = new WaitQueue(), turns = new Turns(waiters), said: string[] = []
  /** Takes three ticks. */
  const act = (name: string) => async ({ signal }: { signal?: AbortSignal | undefined }) => {
    said.push(name)
    try { await waiters.wait(3, signal) } finally { said.push(`${name} ends`) }
    return name
  }
  const tick = async (count = 1) => { for (let i = 0; i < count; i++) { waiters.notify(); await new Promise(resolve => { setImmediate(resolve) }) } }
  return { waiters, turns, said, act, tick }
}
const code = (expected: string) => (error: unknown) => error instanceof ActionError && error.code === expected

test('one after the other, also after one that fails; the first one at once', async () => {
  const { turns, said, act, tick } = player()
  const first = turns.take(act('a')), failed = assert.rejects(turns.take(() => Promise.reject(new Error('b fails'))), /b fails/), last = turns.take(act('c'))
  assert.deepEqual(said, ['a'])
  await tick(7)
  await failed
  assert.deepEqual([await first, await last, said], ['a', 'c', ['a', 'a ends', 'c', 'c ends']])
  void turns.take(act('d'))
  assert.equal(said.at(-1), 'd')
})

test('a signal ends the one that runs, and the next one starts', async () => {
  const { turns, said, act, tick } = player(), stops = new AbortController()
  const first = assert.rejects(turns.take(act('a'), { signal: stops.signal }), code('cancelled')), next = turns.take(act('b'), { signal: new AbortController().signal })
  await tick()
  stops.abort()
  await first
  await tick(4)
  assert.deepEqual([await next, said], ['b', ['a', 'a ends', 'b', 'b ends']])
  await assert.rejects(turns.take(act('c'), { signal: stops.signal }), code('cancelled'))
})

test('who is cancelled before its turn never starts, and lets nobody go before the one that runs', async () => {
  const { turns, said, act, tick } = player(), stops = new AbortController()
  const first = turns.take(act('a')), second = assert.rejects(turns.take(act('b'), { signal: stops.signal }), code('cancelled')), third = turns.take(act('c'))
  stops.abort()
  await second
  await tick()
  assert.deepEqual(said, ['a'])
  await tick(6)
  assert.deepEqual([await first, await third, said], ['a', 'c', ['a', 'a ends', 'c', 'c ends']])
})

test('the ticks count from the call, for all of it', async () => {
  const { turns, said, act, tick } = player(), signal = new AbortController().signal
  const first = turns.take(act('a'), { ticks: 3 }), late = assert.rejects(turns.take(act('b'), { ticks: 4, signal }), code('timeout'))
  await tick(3)
  assert.equal(await first, 'a')
  await tick()
  await late
  assert.deepEqual(said, ['a', 'a ends', 'b', 'b ends'])
})

test('what is asked for with the wait of a turn is a part of it, and after it no more', async () => {
  const { waiters, turns, said, act, tick } = player()
  let later: Wait = {}
  const whole = turns.take(async wait => {
    later = wait
    const { signal, ...rest } = wait
    await turns.take(act('a'), { ...rest, signal })
    await turns.take(act('b'), wait)
  })
  const next = turns.take(act('c'))
  await tick(12)
  await Promise.all([whole, next])
  assert.deepEqual(said, ['a', 'a ends', 'b', 'b ends', 'c', 'c ends'])
  const other = turns.take(act('d')), last = turns.take(act('e'), later)
  assert.equal(said.at(-1), 'd')
  await tick(8)
  assert.deepEqual([await other, await last, said.at(-1)], ['d', 'e', 'e ends'])
  waiters.notify()
})
