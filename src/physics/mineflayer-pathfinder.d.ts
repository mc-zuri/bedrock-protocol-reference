// What `goto` uses of mineflayer-pathfinder: it plans a way for a bot of mineflayer, and presses its keys. Its own types need mineflayer.
import type { EventEmitter } from 'node:events'
import type { EngineBlock } from './prismarine-block.d.ts'

export interface Cell { x: number, y: number, z: number }

/** A step of the way, with what is to be dug and placed before it. */
export interface Move extends Cell { hash: string, parkour: boolean, toBreak: Cell[], /** `useOne`: a door to click on; `jump`: under the player. */ toPlace: Array<Cell & { useOne?: boolean, jump?: boolean, dx?: number, dy?: number, dz?: number }>, remainingBlocks: number, cost: number, fly?: boolean, glide?: object, boat?: boolean }

export interface Goal {
  heuristic: (cell: Cell) => number
  /** Of a cell of the search, or of the one that the player is in. */
  isEnd: (cell: Cell) => boolean
  hasChanged: () => boolean
  isValid: () => boolean
}

/** A block as the search sees it. `physical`: it can be stood on. `safe`: a body can be in it. */
export interface PathBlock extends Omit<EngineBlock, 'liquid'> { /** Where its top is. */ height: number, safe: boolean, physical: boolean, liquid: boolean, replaceable: boolean, openable: boolean, canFall: boolean }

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
  /** What it costs more to build in a cell. */
  exclusionAreasPlace: Array<(block: { position: Cell }) => number>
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
  /** The plugin asks this for a way, and goes on with the search each tick when it is its own. */
  getPathTo: (movements: Movements, goal: Goal) => Way
  /** Without `startMove` from the player; each round takes as much as a tick may. */
  getPathFromTo: (movements: Movements, from: object, goal: Goal, options?: { startMove?: Move }) => Iterator<Search, never>
  setMovements: (movements: Movements) => void
  /** Null: the bot takes the tool itself. */
  bestHarvestTool: (block: EngineBlock) => null
  /** `dynamic`: it goes on when the goal is reached. */
  setGoal: (goal: Goal | null, dynamic?: boolean) => void
}

export interface PathEvents {
  goal_reached: []
  path_update: [Way]
  path_reset: [reason: string]
  physicsTick: []
  diggingCompleted: []
  /** These two are of the bot, not of the plugin. */
  doorTurned: []
  noBucket: []
  blockUpdate: [before: { type: number, position: Cell }, now: { type: number }]
}

/** A way, or as much of it as is found. */
export interface Way { status: 'success' | 'partial' | 'timeout' | 'noPath', path: Cell[] }
/** What a search has after a tick. `h`: how far the step that is nearest to the goal is from there. */
export interface Search { result: Way, astarContext: { bestNode: { data: Move, h: number } } }

declare const module: {
  pathfinder: (bot: EventEmitter) => void
  Movements: typeof Movements
  goals: { GoalNear: new (x: number, y: number, z: number, range: number) => Goal }
}
export default module
