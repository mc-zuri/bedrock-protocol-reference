// Where the camera is: in the eyes, or behind them as near as the blocks leave room for, as in the game.
import type { Shapes, Vec } from '../shared/messages.ts'

export type Mode = 'first' | 'third' | 'walk'
const BEHIND = 4
/** The camera of the walk view goes around the player. */
export const orbit = { yaw: 0, pitch: 40, distance: 8 }
const FARTHEST = 16, CLOSEST = 2

export function turnOrbit (yaw: number, pitch: number): void {
  orbit.yaw += yaw
  orbit.pitch = Math.max(-89.9, Math.min(89.9, orbit.pitch + pitch))
}
export function zoomOrbit (factor: number): void { orbit.distance = Math.max(CLOSEST, Math.min(FARTHEST, orbit.distance * factor)) }

/** Eight rays go from the corners of a cube around the eyes. */
const CORNER = 0.1
export const NEAR = 0.05
const NEAREST = 0.25

const RADIANS = Math.PI / 180
const along = (from: Vec, way: Vec, far: number): Vec => ({ x: from.x + way.x * far, y: from.y + way.y * far, z: from.z + way.z * far })

/** To where a look goes. */
export function wayOf ({ yaw, pitch }: { yaw: number, pitch: number }): Vec {
  const y = yaw * RADIANS, p = pitch * RADIANS
  return { x: -Math.sin(y) * Math.cos(p), y: -Math.sin(p), z: Math.cos(y) * Math.cos(p) }
}

/** The boxes that stop the camera, as the server of the demo tells them. */
export class Blocks {
  private readonly sections = new Map<string, Uint16Array>()
  private readonly boxes = new Map<number, number[][]>()

  add ({ x, y, z, cells, boxes }: Shapes): void {
    for (const [kind, shape] of boxes) this.boxes.set(kind, shape)
    if (cells) this.sections.set(`${x} ${y} ${z}`, new Uint16Array(cells))
    else this.sections.delete(`${x} ${y} ${z}`)
  }

  clear (): void {
    this.sections.clear()
    this.boxes.clear()
  }

  private at (x: number, y: number, z: number): number[][] {
    const kind = this.sections.get(`${x >> 4} ${y >> 4} ${z >> 4}`)?.[(x & 15) | (z & 15) << 4 | (y & 15) << 8]
    return (kind && this.boxes.get(kind)) || []
  }

  /** Whether a point is in a whole block. */
  hides ({ x, y, z }: Vec): boolean {
    return this.at(Math.floor(x), Math.floor(y), Math.floor(z)).some(box => box.every((side, i) => side === (i < 3 ? 0 : 1)))
  }

  /** How far a ray goes until it meets a box, up to `far`. */
  reach (from: Vec, way: Vec, far: number): number {
    let done = 0
    while (done < far) {
      // a little further, to be in the next cell and not on its side
      const inside = along(from, way, done + 1e-6), cell = { x: Math.floor(inside.x), y: Math.floor(inside.y), z: Math.floor(inside.z) }
      const hits = this.at(cell.x, cell.y, cell.z).map(box => enters(from, way, cell, box)).filter(hit => hit !== undefined)
      if (hits.length) return Math.min(far, ...hits)
      const next = (['x', 'y', 'z'] as const).map(axis => way[axis] === 0 ? Infinity : (cell[axis] + (way[axis] > 0 ? 1 : 0) - from[axis]) / way[axis])
      done = Math.max(done + 1e-6, Math.min(...next))
    }
    return far
  }
}

/** How far it is to a box, or out of it for who is inside. */
function enters (from: Vec, way: Vec, cell: Vec, box: number[]): number | undefined {
  let near = -Infinity, far = Infinity
  for (const [i, axis] of (['x', 'y', 'z'] as const).entries()) {
    const low = cell[axis] + box[i]! - from[axis], high = cell[axis] + box[i + 3]! - from[axis]
    if (way[axis] === 0) {
      if (low > 0 || high < 0) return undefined
      continue
    }
    near = Math.max(near, Math.min(low / way[axis], high / way[axis]))
    far = Math.min(far, Math.max(low / way[axis], high / way[axis]))
  }
  return near > far || far < 0 ? undefined : near >= 0 ? near : far
}

/** How far behind the eyes the camera is: 0 is in them. */
export function distanceOf (mode: Mode, eyes: Vec, way: Vec, blocks: Blocks): number {
  if (mode === 'first' || blocks.hides(eyes)) return 0
  const behind = mode === 'walk' ? orbit.distance : BEHIND, back = { x: -way.x, y: -way.y, z: -way.z }, sides = [-CORNER, CORNER]
  const free = sides.flatMap(x => sides.flatMap(y => sides.map(z => blocks.reach({ x: eyes.x + x, y: eyes.y + y, z: eyes.z + z }, back, behind + NEAR))))
  return Math.max(NEAREST, Math.min(behind, Math.min(...free) - NEAR))
}

export const placeOf = (eyes: Vec, way: Vec, distance: number): Vec => along(eyes, way, -distance)
