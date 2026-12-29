// Where `goto` goes, as mineflayer-pathfinder searches it: on foot and through water.
import pathfinding, { type Cell, type Goal, type Move, type PathBlock } from 'mineflayer-pathfinder'
import type { Bot } from './bot.ts'
import { getsPast } from './doorways.ts'
import { FALLS, type Hands } from './hands.ts'
import { DOOR } from '../state/door.ts'
import type { WorldState } from '../state/world.ts'

export const WATER = /water|^bubble_column$/
const LIQUID = /water|lava|^bubble_column$/
/** What hurts, holds or takes away who is in it or on it. */
const HARMS = /lava|^(soul_)?(fire|campfire)$|^(magma|cactus|web|sweet_berry_bush|wither_rose|powder_snow|pointed_dripstone|portal|end_portal|end_gateway)$/
/** What holds something, or is somebody's: the way does not go through it. */
const KEPT = /chest|barrel|shulker_box|furnace|smoker|hopper|dispenser|dropper|crafter|brewing_stand|jukebox|lectern|decorated_pot|bed$|_sign$|spawner|beacon|conduit|lodestone|respawn_anchor|^frame$|glow_frame/
/** To place a block takes as long as to walk so many: the player sneaks to the edge for it. */
const PLACE = 4
/** For the plugin: which item it is, the hands know. */
const BUILDS = {}

/** On foot and through water. */
export class OnFoot extends pathfinding.Movements {
  /** What it may do where it stands on something. */
  dig = false
  build = false
  opens = false
  /** The cells of this step had a door. */
  private atDoor = false
  private readonly world: WorldState
  private readonly hands: Hands

  constructor (bot: Pick<Bot, 'registry'>, hands: Hands, world: WorldState) {
    super(bot)
    this.hands = hands
    this.world = world
    Object.assign(this, { canDig: false, allow1by1towers: false, allowParkour: false, scafoldingBlocks: [], climbables: new Set(), placeCost: PLACE })
    this.openable = new Set(Object.entries(bot.registry.blocksByName).flatMap(([name, block]) => DOOR.test(name) ? [(block as { id: number }).id] : []))
  }

  override getBlock (at: Cell, dx: number, dy: number, dz: number): PathBlock {
    const block = super.getBlock(at, dx, dy, dz)
    // where the client has not got the world
    if (!block.position) return block
    const { name } = block
    if (LIQUID.test(name)) block.liquid = block.replaceable = true
    block.canFall = FALLS.test(name)
    if (HARMS.test(name)) block.safe = block.physical = false
    if (DOOR.test(name)) {
      // what it lets by is told for each step, in getNeighbors: a flap that is shut is a floor
      this.atDoor = block.safe = true
      block.physical &&= block.shapes!.some(([x0, , z0, x1, , z1]) => x1! - x0! === 1 && z1! - z0! === 1)
    }
    // it has a shape in some versions only
    if (name === 'ladder') block.physical = false
    return block
  }

  override startSearch (goal: Goal): void {
    super.startSearch(goal)
    this.hands.forgetTimes()
  }

  override getNeighbors (from: Cell): Move[] {
    const stands = !this.getBlock(from, 0, 0, 0).liquid
    this.canDig = this.dig && stands
    this.allow1by1towers = this.build
    this.atDoor = false
    // the plugin does not look where the head is
    this.getBlock(from, 0, 1, 0)
    const all = super.getNeighbors(from), moves = this.atDoor ? all.filter(move => getsPast(this, this.world, from, move)) : all
    return stands ? moves : moves.filter(({ toPlace }) => !toPlace.length)
  }

  override countScaffoldingItems (): number { return this.build ? this.hands.count() : 0 }
  override getScaffoldingItem (): object { return BUILDS }

  override safeToBreak (block: PathBlock): boolean {
    return !!block.position && !HARMS.test(block.name) && !KEPT.test(block.name) && super.safeToBreak(block)
  }

  /** Not across a corner where the floor hurts. */
  override getMoveDiagonal (from: Cell, to: { x: number, z: number }, moves: Move[]): void {
    if ([this.getBlock(from, to.x, -1, 0), this.getBlock(from, 0, -1, to.z)].some(({ name }) => HARMS.test(name))) return
    super.getMoveDiagonal(from, to, moves)
  }
}
