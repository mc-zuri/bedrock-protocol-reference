// Jumps that mineflayer-pathfinder does not look for: slantwise over a gap, and down to a block below. Its own go straight on.
import type { Cell, Move, PathBlock } from 'mineflayer-pathfinder'

/** How far a sprint gets from the middle of a block to that of another one, by how much higher that is. Measured with the physics, and a bit less. */
const farthest = (rise: number): number => rise > 0.05 ? 4.2 : rise > -0.95 ? 4.5 : 5.1
const HALF_WIDTH = 0.3
/** Nearer than this to the end the player comes down. */
const COMES_DOWN = 1.6
/** Over a way of the same length on foot: a jump can go wrong. */
const COST = 1

interface Jump { x: number, z: number, far: number, /** The columns between. */ over: Array<{ x: number, z: number, left: number }>, /** Without a floor there, nobody can walk on and jump later. */ next: { x: number, z: number } }

const JUMPS: readonly Jump[] = Array.from({ length: 121 }, (_, i) => ({ x: i % 11 - 5, z: Math.floor(i / 11) - 5 })).flatMap(({ x, z }) => {
  const far = Math.hypot(x, z), over = new Map<string, Jump['over'][number]>(), most = Math.max(Math.abs(x), Math.abs(z))
  if (far < 2 || far > farthest(-1)) return []
  for (let way = 0; way <= far; way += 0.1) {
    for (const side of [-HALF_WIDTH, HALF_WIDTH]) for (const along of [-HALF_WIDTH, HALF_WIDTH]) {
      const at = { x: Math.floor(0.5 + x * way / far + side), z: Math.floor(0.5 + z * way / far + along) }
      if ((at.x || at.z) && (at.x !== x || at.z !== z)) over.set(`${at.x} ${at.z}`, { ...at, left: far - way })
    }
  }
  return [{ x, z, far, over: [...over.values()], next: { x: Math.round(x / most), z: Math.round(z / most) } }]
})

interface Walker {
  maxDropDown: number
  getBlock: (at: Cell, dx: number, dy: number, dz: number) => PathBlock
}

/** Where a sprint can jump to from a cell; `move` makes a step of it. */
export function jumpsFrom (walker: Walker, from: Cell, move: (to: Cell, cost: number) => Move): Move[] {
  const at = (x: number, up: number, z: number) => walker.getBlock(from, x, up, z), isFree = (x: number, up: number, z: number) => { const { safe, liquid } = at(x, up, z); return safe && !liquid }
  const ground = at(0, -1, 0)
  if (!ground.physical || !isFree(0, 0, 0) || !isFree(0, 2, 0)) return []
  const isOpen = new Map<string, boolean>()
  return JUMPS.flatMap(({ x, z, far, over, next }) => {
    const key = `${next.x} ${next.z}`
    if (!isOpen.has(key)) isOpen.set(key, !at(next.x, -1, next.z).physical && isFree(next.x, 0, next.z))
    if (!isOpen.get(key)) return []
    // the highest floor
    let up = 1
    while (up > -walker.maxDropDown && isFree(x, up - 1, z) && !at(x, up - 1, z).physical) up--
    const floor = at(x, up - 1, z), rise = floor.height - ground.height
    if (!floor.physical || up <= -walker.maxDropDown || rise > 1.05 || far > farthest(rise)) return []
    // the plugin has these
    if ((!x || !z) && far <= 4 && up >= -1) return []
    for (let cell = up; cell <= 2 || cell <= up + 1; cell++) if (!isFree(x, cell, z)) return []
    for (const { x: dx, z: dz, left } of over) for (let cell = left < COMES_DOWN ? Math.min(0, up) : 0; cell <= 3; cell++) if (!isFree(dx, cell, dz)) return []
    return [move({ x: from.x + x, y: from.y + up, z: from.z + z }, far + COST)]
  })
}
