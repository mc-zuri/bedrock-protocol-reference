// The way of the player as lines and boxes for the viewer: the ground, each move through the air as it is flown, and the blocks that change.
import type { Route, RouteStep, Vec } from '../shared/messages.ts'

export const ROUTE_COLORS = {
  walk: 0x69f7ff, partial: 0xffc14d, air: 0xff5cf0, takeOff: 0xffe14d, landing: 0x5cff8a, boat: 0xb07cff, fly: 0xffffff, glide: 0xc0ff3d, breaks: 0xff4d4d, places: 0x4da3ff, opens: 0xff9f40
} as const

export type Shape = { id: string, color: number } & ({ type: 'line' | 'points', points: Vec[], size?: number } | { type: 'boxgrid', start: Vec, end: Vec })
type Air = 'jump' | 'gap' | 'drop'

/** So far over the ground the lines are, or they would be in it. */
const LIFT = 0.15
/** Half of the box where a jump begins, and where it ends. */
const MARK = 0.12
/** The box around a block is so much larger. */
const AROUND = 0.02
const JUMP = 0.42, GRAVITY = 0.08, DRAG = 0.98, MOST = 200
/** How far from the middle of the last step a move leaves the ground, and before the middle of its own it lands. */
const LEAVES: Record<Air, number> = { jump: 0.2, gap: 0.6, drop: 0.8 }
const LANDS: Record<Air, number> = { jump: 0.25, gap: 0.3, drop: 0 }

/** The heights in each tick, from the ground until it lands `rise` higher. */
export function heights (rise: number, jumps: boolean): number[] {
  const all = [0]
  let y = 0, speed = jumps ? JUMP : 0
  for (let tick = 0; tick < MOST; tick++) {
    y += speed
    speed = (speed - GRAVITY) * DRAG
    if (speed < 0 && y <= rise) break
    if (y !== all.at(-1)) all.push(y)
  }
  return [...all, rise]
}

const lift = ({ x, y, z }: Vec): Vec => ({ x, y: y + LIFT, z })
const box = (id: string, { x, y, z }: Vec, color: number): Shape => ({ type: 'boxgrid', id, start: { x: x - AROUND, y: y - AROUND, z: z - AROUND }, end: { x: x + 1 + AROUND, y: y + 1 + AROUND, z: z + 1 + AROUND }, color })
/** Along all edges of a small box, some of them twice: the viewer has no grid of less than a block. */
const EDGES = ['000', '100', '101', '001', '000', '010', '110', '100', '110', '111', '101', '111', '011', '001', '011', '010']
const smallBox = (id: string, { x, y, z }: Vec, color: number): Shape => ({ type: 'line', id, points: EDGES.map(corner => { const [dx, dy, dz] = corner.split('').map(side => side === '1' ? MARK : -MARK) as [number, number, number]; return { x: x + dx, y: y + LIFT + dy, z: z + dz } }), color })

function flight (from: Vec, to: Vec, move: Air): Vec[] {
  const far = Math.hypot(to.x - from.x, to.z - from.z) || 1, ux = (to.x - from.x) / far, uz = (to.z - from.z) / far
  const out = Math.min(LEAVES[move], far), end = far - Math.min(LANDS[move], far - out), way = heights(to.y - from.y, move !== 'drop')
  return way.map((height, tick) => { const along = out + (end - out) * tick / (way.length - 1); return { x: from.x + ux * along, y: from.y + height, z: from.z + uz * along } })
}

const isAir = (move: RouteStep['move']): move is Air => move === 'jump' || move === 'gap' || move === 'drop'

export function shapesOf ({ path, complete }: Route): Shape[] {
  const ground = complete ? ROUTE_COLORS.walk : ROUTE_COLORS.partial, shapes: Shape[] = []
  let line: { color: number, points: Vec[] } = { color: ground, points: [] }
  const add = (id: string, color: number, points: Vec[]) => { if (points.length > 1) shapes.push({ type: 'line', id, points: points.map(lift), color }) }
  const begin = (color: number, points: Vec[]) => { add(`way ${shapes.length}`, line.color, line.points); line = { color, points } }
  const mark = (id: string, at: Vec, color: number) => { shapes.push(smallBox(id, at, color)) }
  for (const [i, step] of path.entries()) {
    const { x, y, z, move } = step, at = { x, y, z }, before = path[i - 1]
    // from the first step on: a line from the feet would stay behind the player
    if (before && isAir(move)) {
      const way = flight(before, at, move), first = way[0]!, last = way.at(-1)!
      line.points.push(first)
      begin(ground, [last, at])
      add(`air ${i}`, ROUTE_COLORS.air, way)
      mark(`take-off ${i}`, first, ROUTE_COLORS.takeOff)
      mark(`landing ${i}`, last, ROUTE_COLORS.landing)
    } else {
      const color = move === 'boat' || move === 'fly' || move === 'glide' ? ROUTE_COLORS[move] : ground
      if (color !== line.color) begin(color, before ? [{ x: before.x, y: before.y, z: before.z }] : [])
      line.points.push(at)
    }
    for (const what of ['breaks', 'places', 'opens'] as const) for (const block of step[what]) shapes.push(box(`${what} ${block.x} ${block.y} ${block.z}`, block, ROUTE_COLORS[what]))
  }
  begin(ground, [])
  if (path.length) shapes.push({ type: 'points', id: 'steps', points: path.map(lift), color: ground, size: 6 })
  return shapes
}
