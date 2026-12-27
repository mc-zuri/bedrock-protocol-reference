import assert from 'node:assert/strict'
import { test } from 'node:test'
import { TimeoutError } from './clock.ts'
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
