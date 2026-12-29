// The player does one thing at a time: two at once would close each other's screens, take each other's slots, or change the tool in the hand.
import { TimeoutError } from '../errors.ts'
import { stoppedBy, TURN, type Wait, type WaitQueue } from './waiter.ts'

/** When what was there before has ended; an error when the signal comes first. */
function turnAfter (before: Promise<unknown>, signal: AbortSignal | undefined): Promise<void> {
  return new Promise((resolve, reject) => {
    const stop = () => { if (signal) reject(stoppedBy(signal, 'its turn')) }
    signal?.addEventListener('abort', stop)
    void before.then(() => { signal?.removeEventListener('abort', stop); resolve() })
  })
}

export class Turns {
  private readonly waiters: Pick<WaitQueue, 'after'>
  private last: Promise<unknown> | undefined
  private now: object | undefined

  constructor (waiters: Pick<WaitQueue, 'after'>) { this.waiters = waiters }

  /** Something is done, or waits for its turn. */
  get isBusy (): boolean { return this.last !== undefined }

  /**
   * Does it at once, or when what was asked for before has ended, however that went. `act` gives what it gets to all that it waits for:
   * what takes a turn with that is a part of this one.
   */
  take<T> (act: (wait: Wait) => Promise<T>, limit: Wait = {}): Promise<T> {
    if (limit[TURN] && limit[TURN] === this.now) return act(limit)
    const { ticks, signal: given } = limit, turn = {}
    if (given?.aborted) return Promise.reject(stoppedBy(given, 'its turn'))
    const before = this.last, late = new AbortController(), signal = ticks === undefined ? given : AbortSignal.any([late.signal, ...given ? [given] : []])
    const stop = ticks === undefined ? undefined : this.waiters.after(ticks, () => { late.abort(new TimeoutError(`${ticks} ticks have passed`)) })
    const run = async () => {
      try {
        if (before) await turnAfter(before, signal)
        this.now = turn
        return await act({ ticks, signal, [TURN]: turn })
      } finally {
        stop?.()
        if (this.now === turn) this.now = undefined
      }
    }
    const result = run(), ended = Promise.allSettled([before, result]).then(() => { if (this.last === ended) this.last = undefined })
    this.last = ended
    return result
  }
}
