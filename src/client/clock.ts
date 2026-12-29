// Time in ticks, with optional sub-tick frame ticks for hardware input/camera updates. Nothing else here looks at a clock or starts a timer.

export interface Clock {
  /** The ticks since it was made. */
  readonly now: number
  /** Calls `listener` on every simulation tick (50 ms in RealClock) until the returned function is called. */
  onTick: (listener: () => void) => () => void
  /** Optional sub-tick frame callback (receives frame delta time in ms) for hardware input sampling. */
  onFrame?: (listener: (dtMs: number) => void) => () => void
}

class Listeners<Args extends unknown[]> {
  private readonly set = new Set<(...args: Args) => void>()

  add (listener: (...args: Args) => void): () => void {
    this.set.add(listener)
    return () => { this.set.delete(listener) }
  }

  get idle (): boolean { return this.set.size === 0 }

  fire (...args: Args): void {
    for (const listener of [...this.set]) listener(...args)
  }
}

/** A computer that has stood still does not do all the ticks of that time: the game too makes up for 10 at most. */
const MADE_UP = 10

/** Ticks as a server does: every 50 ms while something listens, plus optional frame ticks when a frame listener is active. */
export class RealClock implements Clock {
  private count = 0
  private readonly ticks = new Listeners<[]>()
  private readonly frames = new Listeners<[dtMs: number]>()
  private readonly length: number
  private readonly frameLength: number
  private timer: NodeJS.Timeout | undefined
  private frameTimer: NodeJS.Timeout | undefined

  constructor (length = 50, frameLength = 16) {
    this.length = length
    this.frameLength = frameLength
  }

  get now (): number { return this.count }

  onTick (listener: () => void): () => void {
    const remove = this.ticks.add(listener)
    if (!this.timer) this.schedule(performance.now() + this.length)
    return () => {
      remove()
      if (this.ticks.idle) { clearTimeout(this.timer); this.timer = undefined }
    }
  }

  /** A timer is late, by up to 15 ms on Windows: the next one is that much earlier. */
  private schedule (due: number): void {
    this.timer = setTimeout(() => {
      this.schedule(Math.max(due, performance.now() - MADE_UP * this.length) + this.length)
      this.count++
      this.ticks.fire()
    }, Math.max(1, due - performance.now())).unref()
  }

  onFrame (listener: (dtMs: number) => void): () => void {
    const remove = this.frames.add(listener)
    this.frameTimer ??= setInterval(() => { this.frames.fire(this.frameLength) }, this.frameLength).unref()
    return () => {
      remove()
      if (this.frames.idle) { clearInterval(this.frameTimer); this.frameTimer = undefined }
    }
  }
}

/** Ticks and frames only when told to, as fast as the code runs. */
export class ManualClock implements Clock {
  private count = 0
  private readonly ticks = new Listeners<[]>()
  private readonly frames = new Listeners<[dtMs: number]>()

  get now (): number { return this.count }

  onTick (listener: () => void): () => void { return this.ticks.add(listener) }

  onFrame (listener: (dtMs: number) => void): () => void { return this.frames.add(listener) }

  /** Runs simulation ticks. After each, everything that awaited it has gone as far as it can. */
  async tick (count = 1): Promise<void> {
    for (let i = 0; i < count; i++) {
      this.count++
      this.ticks.fire()
      await settled()
    }
  }

  /** Runs sub-tick frame ticks without advancing the simulation tick counter. */
  async frame (dtMs = 16.6667, count = 1): Promise<void> {
    for (let i = 0; i < count; i++) {
      this.frames.fire(dtMs)
      await settled()
    }
  }
}

/** When all promises that can go on have done so. */
export const settled = (): Promise<void> => new Promise(resolve => { setImmediate(resolve) })
