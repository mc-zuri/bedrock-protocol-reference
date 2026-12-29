// Tick-driven promise waiters: each predicate is tried immediately and then on every tick until it matches, times out, or closes.
import { ActionError, TimeoutError } from '../errors.ts'

/** Marks what is asked for within a turn: see turns.ts. */
export const TURN: unique symbol = Symbol('turn')

/** How long to wait: the last argument of all that waits, or a part of it. */
export interface Wait {
  /** The most ticks that all of it may take, with the wait for its turn; without it each step has its own limit. */
  ticks?: number | undefined
  /** Ends it early: `AbortSignal.timeout(5000)`, or that of an AbortController. */
  signal?: AbortSignal | undefined
  /** The turn that it is a part of. */
  readonly [TURN]?: object
}

/** The error of who waits for something when the signal ends that. */
export function stoppedBy ({ reason }: AbortSignal, what: string): ActionError {
  return reason instanceof Error && reason.name === 'TimeoutError'
    ? new TimeoutError(`${reason.message} (it waited for ${what})`, { cause: reason })
    : new ActionError('cancelled', `Cancelled while it waited for ${what}`, { cause: reason })
}

export class WaitQueue {
  private readonly waiting = new Set<() => void>()
  private closedError?: Error

  /** Evaluates all pending waiters (called at the end of each tick). */
  notify (): void {
    for (const check of [...this.waiting]) check()
  }

  /** Rejects all remaining waiters with `error` once predicates have had a final check. */
  close (error: Error): void {
    this.closedError = error
    this.notify()
  }

  /** Waits until `test` returns a truthy value, tried immediately and on each of the next `ticks` ticks. */
  until<T> (test: () => T | undefined | false | null, what: string, ticks: number, signal?: AbortSignal): Promise<T> {
    if (signal?.aborted) return Promise.reject(stoppedBy(signal, what))
    return new Promise((resolve, reject) => {
      let left = ticks
      const stop = () => { if (signal) fail(stoppedBy(signal, what)) }
      const end = () => { this.waiting.delete(check); signal?.removeEventListener('abort', stop) }
      const fail = (error: unknown) => { end(); reject(error as Error) }
      const check = () => {
        try {
          const value = test()
          if (value) { end(); resolve(value) } else if (this.closedError) fail(this.closedError)
          else if (left-- === 0) fail(new TimeoutError(`Waited ${ticks} ticks for ${what}`))
        } catch (error) { fail(error) }
      }
      signal?.addEventListener('abort', stop)
      this.waiting.add(check)
      check()
    })
  }

  /** Waits for `ticks` ticks to pass. */
  async wait (ticks: number, signal?: AbortSignal): Promise<void> {
    let left = ticks
    await this.until(() => left-- === 0, `${ticks} ticks`, Infinity, signal)
  }

  /** Calls `act` when so many ticks have passed, and those who wait have had the last of them; until the function that it gives is called. */
  after (ticks: number, act: () => void): () => void {
    let left = ticks
    const count = () => {
      if (--left > 0) return
      this.waiting.delete(count)
      queueMicrotask(act)
    }
    this.waiting.add(count)
    return () => { this.waiting.delete(count) }
  }
}
