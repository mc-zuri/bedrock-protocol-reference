// Steps through doors, trapdoors and gates: whether the leaf lets the body by, or does after a click.
import type { Cell, Move, PathBlock } from 'mineflayer-pathfinder'
import type { Vec3 } from '../protocol/packets.ts'
import { doorAt, type Door, type Leaf } from '../state/door.ts'
import { blockKey, type WorldState } from '../state/world.ts'

/** A click takes as long as to walk so many blocks. */
const CLICK = 2
/** The body is in the middle of its cell, and steps over what is lower. */
const HALF = 0.3, HEIGHT = 1.8, STEP = 0.5625

interface Box { from: Vec3, to: Vec3 }
interface Walker {
  opens: boolean
  dig: boolean
  getBlock: (at: Cell, dx: number, dy: number, dz: number) => PathBlock
  safeToBreak: (block: PathBlock) => boolean
  safeOrBreak: (block: PathBlock, toBreak: Cell[]) => number
}

/** Where the body is between two cells, with its feet from `low` to `high`. */
const body = (a: Cell, b: Cell, low: number, high: number): Box => ({
  from: { x: Math.min(a.x, b.x) + 0.5 - HALF, y: low + STEP, z: Math.min(a.z, b.z) + 0.5 - HALF },
  to: { x: Math.max(a.x, b.x) + 0.5 + HALF, y: high + HEIGHT, z: Math.max(a.z, b.z) + 0.5 + HALF }
})

const hits = ({ from, to }: Box, { x, y, z }: Vec3, leaf: Leaf | undefined): boolean => leaf !== undefined &&
  from.x < x + leaf[3] && to.x > x + leaf[0] && from.y < y + leaf[4] && to.y > y + leaf[1] && from.z < z + leaf[5] && to.z > z + leaf[2]

function * cellsOf ({ from, to }: Box): Generator<Vec3> {
  for (let x = Math.floor(from.x); x < to.x; x++) for (let y = Math.floor(from.y); y < to.y; y++) for (let z = Math.floor(from.z); z < to.z; z++) yield { x, y, z }
}

/** Adds to a step the clicks that it needs, or what is to be dug. False when it can not be done. */
export function getsPast (walker: Walker, world: WorldState, from: Cell, move: Move): boolean {
  // they have looked for themselves
  if (move.glide || move.boat) return true
  // who stands on a flap needs that much more room for the head
  const lift = (cell: Cell) => { const height = doorAt(world, cell)?.leaf?.[4] ?? 1; return height < STEP ? height : 0 }, [here, there] = [lift(from), lift(move)]
  // up, over, and down
  const top = Math.max(from.y, move.y), way = [body(from, from, from.y, top + here), body(from, move, top, top + Math.max(here, there)), body(move, move, move.y, top + there)]
  const blocking = new Map<string, Door>(), near = Math.abs(move.x - from.x) + Math.abs(move.z - from.z) <= 1
  const blocks = (cell: Vec3, leaf: Leaf | undefined) => way.some(part => hits(part, cell, leaf))
  for (const part of way) {
    for (const cell of cellsOf(part)) {
      const door = doorAt(world, cell)
      if (!door || !blocks(cell, door.leaf)) continue
      const turns = walker.opens && door.byHand && near && !move.fly && !blocks(cell, door.turned)
      if (!turns && !(walker.dig && !move.fly)) return false
      blocking.set(blockKey(door.position), { ...door, byHand: turns })
    }
  }
  for (const { position, byHand } of blocking.values()) {
    if (byHand) {
      move.cost += CLICK
      move.toPlace.unshift({ ...position, useOne: true })
    } else {
      const block = walker.getBlock(position, 0, 0, 0)
      block.safe = false
      const cost = walker.safeOrBreak(block, move.toBreak)
      if (cost >= 100) return false
      move.cost += cost
    }
  }
  return true
}
