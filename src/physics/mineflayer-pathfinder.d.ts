// What `goto` uses of mineflayer-pathfinder: it plans a way for a bot of mineflayer, and presses its keys. Its own types need mineflayer.
import type { EventEmitter } from 'node:events'
import type { EngineBlock } from './prismarine-block.d.ts'

export interface Cell { x: number, y: number, z: number }

/** A step of the way, with what is to be dug and placed before it. */
export interface Move extends Cell { toBreak: Cell[], /** `useOne`: a door to click on. */ toPlace: Array<Cell & { useOne?: boolean }>, remainingBlocks: number, cost: number, fly?: boolean, glide?: object, boat?: boolean }

export interface Goal {
  heuristic: (cell: Cell) => number
  /** Of a cell of the search, or of the one that the player is in. */
  isEnd: (cell: Cell) => boolean
  hasChanged: () => boolean
  isValid: () => boolean
}

/** A block as the search sees it. `physical`: it can be stood on. `safe`: a body can be in it. */
export interface PathBlock extends Omit<EngineBlock, 'liquid'> { safe: boolean, physical: boolean, liquid: boolean, replaceable: boolean, openable: boolean, canFall: boolean }

export class Movements {
  constructor (bot: object)
  canDig: boolean
  allow1by1towers: boolean
  allowParkour: boolean
  allowSprinting: boolean
  allowEntityDetection: boolean
  entityCost: number
  maxDropDown: number
  placeCost: number
  allowBoats: boolean
  allowFlying: boolean
  allowGliding: boolean
  /** Hits the boat when it has got out. */
  pickUpBoat: boolean
  /** The blocks that open, by their type. */
  openable: Set<number>
  scafoldingBlocks: number[]
  climbables: Set<number>
  /** A search begins. */
  startSearch (goal: Goal): void
  safeToBreak (block: PathBlock): boolean
  /** What it costs to be there; 100 or more when nobody can. Adds what is to be dug. */
  safeOrBreak (block: PathBlock, toBreak: Cell[]): number
  getNeighbors (from: Cell): Move[]
  countScaffoldingItems (): number
  getScaffoldingItem (): object
  getBlock (at: Cell, dx: number, dy: number, dz: number): PathBlock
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
  /** Null: the bot takes the tool itself. */
  bestHarvestTool: (block: EngineBlock) => null
  /** `dynamic`: it goes on when the goal is reached. */
  setGoal: (goal: Goal | null, dynamic?: boolean) => void
}

export interface PathEvents {
  goal_reached: []
  path_update: [{ status: 'success' | 'partial' | 'timeout' | 'noPath', path: Cell[] }]
  path_reset: [reason: string]
  physicsTick: []
  diggingCompleted: []
  /** These two are of the bot, not of the plugin. */
  doorTurned: []
  noBucket: []
  blockUpdate: [before: { type: number, position: Cell }, now: { type: number }]
}

declare const module: {
  pathfinder: (bot: EventEmitter) => void
  Movements: typeof Movements
  goals: { GoalNear: new (x: number, y: number, z: number, range: number) => Goal }
}
export default module
