// The way of `goto` as others see it: how the player gets to each step, and what it does to the world for that.
import type { Cell, Move } from 'mineflayer-pathfinder'
import type { Vec3 } from '../protocol/packets.ts'

/** `gap`: a jump over one; `jump`: up a block, or onto one that is placed under the player. */
export type StepMove = 'walk' | 'jump' | 'gap' | 'drop' | 'boat' | 'fly' | 'glide'

export interface PathStep extends Vec3 {
  move: StepMove
  /** The blocks that it digs through, that it builds with, and the doors that it clicks on. */
  breaks: Vec3[]
  places: Vec3[]
  opens: Vec3[]
}

/** Higher than this the player jumps, and lower it falls: it walks up a slab. */
const STEP = 0.6
const cell = ({ x, y, z }: Vec3): Vec3 => ({ x, y, z })

export function stepsOf (from: Vec3, path: ReadonlyArray<Cell & Partial<Move>>): PathStep[] {
  return path.map((step, i) => {
    const { toBreak = [], toPlace = [] } = step, rise = step.y - (path[i - 1] ?? from).y
    return {
      ...cell(step),
      move: step.boat ? 'boat' : step.glide ? 'glide' : step.fly ? 'fly' : step.parkour ? 'gap' : rise > STEP ? 'jump' : rise < -STEP ? 'drop' : 'walk',
      breaks: toBreak.map(cell),
      places: toPlace.flatMap(({ x, y, z, dx = 0, dy = 0, dz = 0, useOne }) => useOne ? [] : [{ x: x + dx, y: y + dy, z: z + dz }]),
      opens: toPlace.flatMap(place => place.useOne ? [cell(place)] : [])
    }
  })
}
