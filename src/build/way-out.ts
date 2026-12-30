// Whether the player can still leave a building: who closes a room from inside does not get to the rest any more.
import type { Vec3 } from '../protocol/packets.ts'
import { blockKey, isSolid, runtimeIdAt, type WorldState } from '../state/world.ts'
import { add } from '../client/look.ts'
import type { Survey } from './survey.ts'

/** Up first: that is the shortest way as long as there is no roof. */
const WAYS: readonly Vec3[] = [{ x: 1, y: 0, z: 0 }, { x: -1, y: 0, z: 0 }, { x: 0, y: 0, z: 1 }, { x: 0, y: 0, z: -1 }, { x: 0, y: -1, z: 0 }, { x: 0, y: 1, z: 0 }]
/** What a hand opens. */
const OPENS = /^(?!iron_).*(door|fence_gate)$/

export class WayOut {
  private readonly world: WorldState
  private readonly survey: Survey
  private readonly low: Vec3
  private readonly high: Vec3

  constructor (world: WorldState, survey: Survey) {
    this.world = world
    this.survey = survey
    const all = survey.tasks.map(({ at }) => at), edge = (of: (a: number, b: number) => number) => all.reduce((a, b) => ({ x: of(a.x, b.x), y: of(a.y, b.y), z: of(a.z, b.z) }))
    this.low = edge(Math.min)
    this.high = edge(Math.max)
  }

  isInside ({ x, y, z }: Vec3): boolean {
    const { low, high } = this
    return x >= low.x && x <= high.x && y >= low.y && y <= high.y && z >= low.z && z <= high.z
  }

  /** From a cell the player gets out of the building, or to the cell `to`; also when there is a block in `closed`. `climbs` is how high a pillar it can build: without one it only jumps up a step. */
  isOpen (from: Vec3, { closed, to: goal, climbs = Infinity }: { closed?: Vec3, to?: Vec3, climbs?: number }): boolean {
    const shut = closed && blockKey(closed), end = goal && blockKey(goal), seen = new Set([blockKey(from)]), next = [from]
    for (let cell = next.pop(); cell; cell = next.pop()) {
      if (!this.isInside(cell) || blockKey(cell) === end) return true
      for (const way of WAYS) {
        const to = add(cell, way), key = blockKey(to)
        if (seen.has(key) || (way.y > 0 && to.y - from.y > climbs + 1 && this.isFree(add(cell, { x: 0, y: -1, z: 0 })))) continue
        seen.add(key)
        if ([to, { ...to, y: to.y + 1 }].every(at => blockKey(at) !== shut && this.isFree(at))) next.push(to)
      }
    }
    return false
  }

  private isFree (at: Vec3): boolean {
    const id = runtimeIdAt(this.world, at)
    return id !== undefined && (!isSolid(this.world, id) || OPENS.test(this.survey.kindOf(id).name) || this.survey.scaffold.has(blockKey(at)))
  }

  /** Beside the building, the nearest first. */
  around (from: Vec3): Vec3[] {
    const { low, high } = this, found: Vec3[] = []
    for (let x = low.x - 1; x <= high.x + 1; x++) for (let z = low.z - 1; z <= high.z + 1; z++) if (x < low.x || x > high.x || z < low.z || z > high.z) found.push({ x, y: from.y, z })
    return found.sort((a, b) => Math.hypot(a.x - from.x, a.z - from.z) - Math.hypot(b.x - from.x, b.z - from.z))
  }
}
