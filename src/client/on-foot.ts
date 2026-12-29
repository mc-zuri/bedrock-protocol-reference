// Where `goto` goes, as mineflayer-pathfinder searches it: on foot and through water.
import pathfinding, { type Cell, type Goal, type Move, type PathBlock } from 'mineflayer-pathfinder'
import type { Bot } from './bot.ts'
import type { Dangers } from './dangers.ts'
import { getsPast } from './doorways.ts'
import { FALLS, type Hands } from './hands.ts'
import { jumpsFrom } from './jumps.ts'
import type { WaterDrop } from './water-drop.ts'
import { DOOR } from '../state/door.ts'
import { TAKES_CLICKS } from '../state/use-item.ts'
import type { WorldState } from '../state/world.ts'

export const WATER = /water|^bubble_column$/
const LIQUID = /water|lava|^bubble_column$/
/** What hurts, holds or takes away who is in it or on it. */
const HARMS = /lava|^(soul_)?(fire|campfire)$|^(magma|cactus|web|sweet_berry_bush|wither_rose|powder_snow|pointed_dripstone|portal|end_portal|end_gateway)$/
/** What holds something, or is somebody's: the way does not go through it. */
const KEPT = /chest|barrel|shulker_box|furnace|smoker|hopper|dispenser|dropper|crafter|brewing_stand|jukebox|lectern|decorated_pot|bed$|_sign$|spawner|beacon|conduit|lodestone|respawn_anchor|^frame$|glow_frame/
/** To place a block takes as long as to walk so many: the player sneaks to the edge for it. */
const PLACE = 4
/** To pour water and take it back takes as long as to walk so many. */
const POUR = 10
/** For the plugin: which item it is, the hands know. */
const BUILDS = {}

/** On foot and through water. */
export class OnFoot extends pathfinding.Movements {
  /** What it may do where it stands on something. */
  dig = false
  build = false
  opens = false
  /** What it keeps away from. */
  dangers: Dangers | undefined
  /** Falls of more blocks than `highest` end in water that it pours out. */
  waterDrop: WaterDrop | undefined
  private pours = false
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
    this.dangers?.look()
    this.pours = this.waterDrop?.isReady === true
    // it counts to the block that is landed on
    if (this.waterDrop) this.maxDropDown = this.pours ? Infinity : this.waterDrop.highest + 1
  }

  override getNeighbors (from: Cell): Move[] {
    const stands = !this.getBlock(from, 0, 0, 0).liquid
    this.canDig = this.dig && stands
    this.allow1by1towers = this.build
    this.atDoor = false
    // the plugin does not look where the head is
    this.getBlock(from, 0, 1, 0)
    let moves = super.getNeighbors(from)
    if (stands && this.allowParkour && this.allowSprinting) moves.push(...this.jumps(from))
    if (this.atDoor) moves = moves.filter(move => getsPast(this, this.world, from, move))
    if (this.pours) moves = moves.filter(move => this.landsWell(from, move))
    // nobody sneaks in a jump: a chest under a pillar would open
    if (this.build && TAKES_CLICKS.test(this.getBlock(from, 0, -1, 0).name)) moves = moves.filter(({ toPlace }) => !toPlace.some(({ jump }) => jump))
    if (this.dangers) for (const move of moves) move.cost += this.dangers.cost(move)
    return stands ? moves : moves.filter(({ toPlace }) => !toPlace.length)
  }

  /** What the plugin finds goes straight on. */
  private jumps (from: Cell): Move[] {
    return jumpsFrom(this, from, ({ x, y, z }, cost) => Object.assign(Object.create(Object.getPrototypeOf(from) as object) as Move,
      { x, y, z, cost, remainingBlocks: (from as Move).remainingBlocks, toBreak: [], toPlace: [], parkour: true, hash: `${x},${y},${z}` }))
  }

  /** A deep fall ends in water, or beside the block that it begins at and where water can be poured. */
  private landsWell (from: Cell, move: Move): boolean {
    const drop = this.waterDrop!
    if (from.y - move.y <= drop.highest || move.fly || move.glide || this.getBlock(move, 0, 0, 0).liquid) return true
    move.cost += POUR
    return Math.abs(move.x - from.x) + Math.abs(move.z - from.z) === 1 && !move.toBreak.length && drop.takes(from, move)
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
