// Tick-driven promise waiters: each predicate is tried immediately and then on every tick until it matches, times out, or closes.
import { TimeoutError } from './clock.ts'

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
  until<T> (test: () => T | undefined | false | null, what: string, ticks: number): Promise<T> {
    return new Promise((resolve, reject) => {
      let left = ticks
      const fail = (error: unknown) => { this.waiting.delete(check); reject(error as Error) }
      const check = () => {
        try {
          const value = test()
          if (value) { this.waiting.delete(check); resolve(value) } else if (this.closedError) fail(this.closedError)
          else if (left-- === 0) fail(new TimeoutError(`Waited ${ticks} ticks for ${what}`))
        } catch (error) { fail(error) }
      }
      this.waiting.add(check)
      check()
    })
  }

  /** Waits for `ticks` ticks to pass. */
  async wait (ticks: number): Promise<void> {
    let left = ticks
    await this.until(() => left-- === 0, `${ticks} ticks`, Infinity)
  }
}
