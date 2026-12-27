// Time in ticks. Nothing else here looks at a clock or starts a timer, so a test decides when time passes.

export interface Clock {
  /** The ticks since it was made. */
  readonly now: number
  /** Calls `listener` on every tick until the function it returns is called. */
  onTick: (listener: () => void) => () => void
}

/** Something has not come in the ticks that it had. */
export class TimeoutError extends Error {}

class Ticks {
  now = 0
  private readonly listeners = new Set<() => void>()

  add (listener: () => void): () => void {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }

  get idle (): boolean { return this.listeners.size === 0 }

  next (): void {
    this.now++
    for (const listener of [...this.listeners]) listener()
  }
}

/** Ticks as a server does: every 50 ms, while something listens. */
export class RealClock implements Clock {
  private readonly ticks = new Ticks()
  private readonly length: number
  private timer: NodeJS.Timeout | undefined

  constructor (length = 50) { this.length = length }

  get now (): number { return this.ticks.now }

  onTick (listener: () => void): () => void {
    const remove = this.ticks.add(listener)
    this.timer ??= setInterval(() => this.ticks.next(), this.length).unref()
    return () => {
      remove()
      if (this.ticks.idle) { clearInterval(this.timer); this.timer = undefined }
    }
  }
}

/** Ticks only when it is told to, as fast as the code runs. */
export class ManualClock implements Clock {
  private readonly ticks = new Ticks()

  get now (): number { return this.ticks.now }

  onTick (listener: () => void): () => void { return this.ticks.add(listener) }

  /** Runs ticks. After each, everything that awaited it has gone as far as it can. */
  async tick (count = 1): Promise<void> {
    for (let i = 0; i < count; i++) {
      this.ticks.next()
      await settled()
    }
  }
}

/** When all promises that can go on have done so. */
export const settled = (): Promise<void> => new Promise(resolve => { setImmediate(resolve) })
