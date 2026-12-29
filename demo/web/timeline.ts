// The player between two ticks. The ticks do not come evenly, so it is drawn a little behind the newest one, on a clock of its own.
import type { Pose } from '../shared/messages.ts'

const TICK = 50
/** How many ticks behind. */
const BEHIND = 2
/** A clock that is further off than this jumps. */
const OFF = 6
/** Who moves more blocks than this in a tick is put there. */
const TELEPORT = 8
const KEPT = 40

const between = (a: number, b: number, t: number): number => a + (b - a) * t

export class Timeline {
  private poses: Pose[] = []
  private clock: number | undefined
  private read = 0

  push (pose: Pose): void {
    const last = this.poses.at(-1)
    if (last && pose.tick <= last.tick) this.clear()
    this.poses.push(pose)
    if (this.poses.length > KEPT) this.poses.shift()
  }

  clear (): void {
    this.poses = []
    this.clock = undefined
  }

  at (now: number): Pose | undefined {
    const [first] = this.poses, last = this.poses.at(-1)
    if (!first || !last) return undefined
    const wanted = Math.max(first.tick, last.tick - BEHIND), passed = Math.max(0, now - this.read)
    this.read = now
    if (this.clock === undefined || Math.abs(wanted - this.clock) > OFF) this.clock = wanted
    else {
      const clock = this.clock + passed / TICK
      this.clock = Math.min(last.tick, clock + (wanted - clock) * Math.min(1, passed / 1000))
    }
    const clock = this.clock
    const after = this.poses.find(({ tick }) => tick >= clock) ?? last, before = this.poses.findLast(({ tick }) => tick <= clock) ?? first
    const { position: a } = before, { position: b } = after
    if (before === after || Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) > TELEPORT) return after
    const t = (clock - before.tick) / (after.tick - before.tick)
    return { ...after, position: { x: between(a.x, b.x, t), y: between(a.y, b.y, t), z: between(a.z, b.z, t) }, eyes: between(before.eyes, after.eyes, t) }
  }
}
