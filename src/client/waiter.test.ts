import assert from 'node:assert/strict'
import { test } from 'node:test'
import { TimeoutError } from '../errors.ts'
import { WaitQueue } from './waiter.ts'

test('WaitQueue resolves when condition becomes truthy, or rejects on timeout, error, or close', async () => {
  const queue = new WaitQueue()
  let ready = false
  const found = queue.until(() => ready ? 'ok' : undefined, 'ready', 2)
  queue.notify()
  ready = true
  queue.notify()
  assert.equal(await found, 'ok')

  const waited = queue.wait(2)
  queue.notify()
  queue.notify()
  await waited

  const timedOut = assert.rejects(queue.until(() => false, 'nothing', 1), TimeoutError)
  queue.notify()
  await timedOut

  await assert.rejects(queue.until(() => { throw new Error('boom') }, 'boom', 1), /boom/)

  const closed = assert.rejects(queue.until(() => false, 'end', 5), /gone/)
  queue.close(new Error('gone'))
  await closed
})

test('a signal ends a wait: one of the time is a timeout', async () => {
  const queue = new WaitQueue(), stops = new AbortController(), reason = new Error('enough')
  const stopped = assert.rejects(queue.until(() => false, 'nothing', 5, stops.signal), { code: 'cancelled', cause: reason, message: 'Cancelled while it waited for nothing' })
  const kept = queue.until(() => true, 'all', 5, stops.signal)
  stops.abort(reason)
  await stopped
  assert.equal(await kept, true)
  await assert.rejects(queue.wait(1, stops.signal), { code: 'cancelled' })
  await assert.rejects(queue.wait(1, AbortSignal.abort(new DOMException('late', 'TimeoutError'))), { code: 'timeout', name: 'TimeoutError' })
})
