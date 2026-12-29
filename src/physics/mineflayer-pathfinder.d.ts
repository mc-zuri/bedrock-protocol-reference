// What `goto` uses of mineflayer-pathfinder: it plans a way for a bot of mineflayer, and presses its keys. Its own types need mineflayer.
import type { EventEmitter } from 'node:events'
import type { EngineBlock } from './prismarine-block.d.ts'

export interface Cell { x: number, y: number, z: number }

/** A cell that the search has come to. Its hash, "x,y,z", stays as it was. */
export interface Move extends Cell { readonly hash: string }

export interface Goal {
  heuristic: (cell: Cell) => number
  /** Of a cell of the search, or of the one that the player is in. */
  isEnd: (cell: Cell | Move) => boolean
  hasChanged: () => boolean
  isValid: () => boolean
}

/** A block as the search sees it. `physical`: it can be stood on. `safe`: a body can be in it. */
export interface PathBlock extends Omit<EngineBlock, 'liquid'> { safe: boolean, physical: boolean, liquid: boolean }

export class Movements {
  constructor (bot: object)
  canDig: boolean
  allow1by1towers: boolean
  allowParkour: boolean
  scafoldingBlocks: number[]
  climbables: Set<number>
  getBlock (at: Cell, dx: number, dy: number, dz: number): PathBlock
  getNeighbors (from: Move): Move[]
  /** Adds the way to a neighbour over a corner, if there is one. */
  getMoveDiagonal (from: Cell, to: { x: number, z: number }, moves: Move[]): void
}

export interface Pathfinder {
  /** The time in ms, by which a step takes too long. */
  now: (() => number) | null
  /** The most that a search may take, in ms. */
  thinkTimeout: number
  /** The most of it in one tick, in ms and in cells. */
  tickTimeout: number
  tickNodes: number
  setMovements: (movements: Movements) => void
  setGoal: (goal: Goal | null) => void
}

export interface PathEvents {
  goal_reached: []
  path_update: [{ status: 'success' | 'partial' | 'timeout' | 'noPath' }]
  path_reset: [reason: string]
  physicsTick: []
  blockUpdate: [before: { type: number, position: Cell }, now: { type: number }]
}

declare const module: {
  pathfinder: (bot: EventEmitter) => void
  Movements: typeof Movements
  goals: { GoalNear: new (x: number, y: number, z: number, range: number) => Goal }
}
export default module
