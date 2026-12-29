// Goes somewhere with mineflayer-pathfinder: it plans the way and says which keys to press, and the physics does the moving.
import pathfinding, { type Cell, type Goal } from 'mineflayer-pathfinder'
import { Bot } from './bot.ts'
import type { Client } from './client.ts'
import { ROCKET } from './glide.ts'
import { BOAT, Hands } from './hands.ts'
import { OnFoot } from './on-foot.ts'
import type { Nearby } from './player.ts'
import { ActionError } from '../errors.ts'
import type { Vec3 } from '../protocol/packets.ts'
import type { Match } from '../state/inventory.ts'
import { blockKey } from '../state/world.ts'

/** So often it may get stuck, and look for another way. */
const TRIES = 3
/** Who goes around entities goes this much further, in blocks, for each cell that one is in. */
const AROUND = 20
/** Slower than this, in blocks a tick, it stands. */
const STILL = 0.01
/** So many ticks it may stand on the way, when it neither searches nor uses its hands. */
const IDLE = 80
const TICK = 50
/** Who follows plans again when the other one has gone so far, in blocks. */
const MOVED = 2
/** Who follows and finds no way tries again after so many ticks. */
const LATER = 40
/** So many cells are searched in a tick: about 30 ms. By the clock the way would depend on how busy the computer is. */
const CELLS = 500

const cellOf = ({ x, y, z }: Vec3): Vec3 => ({ x: Math.floor(x), y: Math.floor(y), z: Math.floor(z) })

export interface GotoOptions extends Nearby {
  /** It runs where the way is straight. Default: true. */
  sprint?: boolean
  /** It jumps over gaps: of one block, and of up to three when it may sprint. Default: false. */
  jumpGaps?: boolean
  /** The highest drop, in blocks: more than 3, which is the default, hurts. Into water it is any. */
  maxDrop?: number
  /** It goes around mobs and other players, as they stand when it looks for the way. Default: false. */
  avoidEntities?: boolean
  /** It digs through what is in the way when that is shorter, each block with the best tool: not next to water and lava, nor under sand, nor chests and what else holds something. Default: false. */
  dig?: boolean
  /** What it may build with, bridges and pillars, when there is no shorter way: `/^(dirt|cobblestone)$/`. What falls down, as sand, is not used. Default: nothing. */
  build?: Match | undefined
  /** It opens doors, trapdoors and the gates of fences on its way, or shuts what is in the way when it is open, and leaves them so. Those of iron stay as they are. Default: false. */
  openDoors?: boolean
  /** It crosses water in a boat where that is shorter: in one that floats at the bank, or in one that it has, and leaves it on the other side. Default: false. */
  boats?: boolean
  /** It flies where that is shorter, when the player may, as in creative: also to a place in the air, where it stays. Default: false. */
  fly?: boolean
  /** It glides over long ways with the elytra that it wears, and uses the firework rockets that it has. Not where it may fly. Default: false. */
  glide?: boolean
}

export class Walker {
  readonly bot: Bot
  private readonly hands: Hands
  private readonly client: Client
  private readonly movements: OnFoot
  /** The ticks that searches have taken: nobody is stuck in them. */
  private searched = 0

  constructor (client: Client) {
    const foresight = client.internals.physics?.foresee?.()
    if (!foresight) throw new ActionError('not_possible', 'The client has no physics that walks')
    this.client = client
    this.hands = new Hands(client)
    this.bot = new Bot(client, foresight, this.hands)
    pathfinding.pathfinder(this.bot)
    Object.assign(this.bot.pathfinder, { tickTimeout: Infinity, tickNodes: CELLS, bestHarvestTool: () => null })
    this.bot.pathfinder.now = () => (Number(client.state.player.tick) - this.searched) * TICK
    this.movements = new OnFoot(this.bot, this.hands, client.state.world)
    this.bot.pathfinder.setMovements(this.movements)
  }

  walk (to: Vec3, options: GotoOptions): Promise<void> { return this.go(to, options) }

  /** Where the entity is, as long as it is there. */
  async follow (entityId: bigint, options: GotoOptions): Promise<void> {
    const { entities } = this.client, at = () => {
      const entity = entities.get(entityId)
      return entity && !entity.dying ? cellOf(entity.position) : undefined
    }, from = at()
    if (!from) throw new ActionError('not_possible', `There is no entity ${entityId}`)
    await this.go(from, { range: 2, ...options }, at)
  }

  /** With `now` it goes after what is there, and does not end while that gives a cell. */
  private async go (to: Vec3, { range = 0, sprint = true, jumpGaps = false, maxDrop = 3, avoidEntities = false, dig = false, build, openDoors = false, boats = false, fly = false, glide = false, ticks = Infinity, ...wait }: GotoOptions, now?: () => Vec3 | undefined): Promise<void> {
    // it counts to the block that is landed on
    Object.assign(this.movements, { allowSprinting: sprint, allowParkour: jumpGaps, maxDropDown: maxDrop + 1, allowEntityDetection: avoidEntities, entityCost: AROUND, dig, build: build !== undefined, opens: openDoors, allowBoats: boats, pickUpBoat: false, allowFlying: fly && this.client.state.player.abilities.mayFly, allowGliding: glide && !this.client.state.player.abilities.mayFly && this.bot.wears() })
    this.hands.begin(wait, build)
    this.bot.glides = this.movements.allowGliding
    const { client, bot, hands, client: { state: { player } } } = this, name = blockKey(to), goal = this.goalAt(to, range, now), set = () => { bot.pathfinder.setGoal(goal, !!now) }
    /** What the plugin has failed at: in the tick nobody would catch it. */
    let failure: { error: unknown } | undefined
    let searching = false, there = false, lost = false, stuck = 0, idle = 0, rest = 0, from = player.position, problem = this.hindrance() ?? (now || bot.blockAt(to) ? undefined : `The server has not sent the world at ${name}`)
    const reached = () => { there = true }
    /** Who follows tries again later. */
    const fails = (why: string) => { if (now) { rest = LATER; stuck = 0; bot.pathfinder.setGoal(null) } else problem ??= why }
    const { tell } = client.internals.events
    const planned = ({ status, path }: { status: string, path: ReadonlyArray<Cell & { glide?: object }> }) => {
      tell('pathChange', { path: path.map(({ x, y, z }) => ({ x, y, z })), isComplete: status === 'success' })
      searching = status === 'partial'
      // the rockets first: nobody opens the inventory in the air
      if (path.some(({ glide }) => glide) && client.inventory.count(ROCKET)) hands.take(ROCKET).catch(() => {})
      // it comes down somewhere
      if (status === 'noPath' && bot.isGliding) lost = true
      else if (status === 'noPath') fails(`There is no way to ${name}`)
      if (status === 'timeout') fails(`It takes too long to find a way to ${name}`)
    }
    const again = (reason: string) => { if ((reason === 'stuck' || reason === 'goal_missed' || reason === 'dig_error' || reason === 'place_error') && ++stuck === TRIES) fails(`The player gets stuck on the way to ${name}`) }
    const arrived = () => {
      if (failure) throw failure.error
      problem ??= this.hindrance()
      if (problem) throw new ActionError('not_possible', problem)
      if (now) return !now()
      const { velocity: { x, z } } = player
      if (!there || Math.hypot(x, z) >= STILL || !(player.onGround || player.inWater || player.abilities.flying)) return false
      if (this.isIn(goal)) return true
      // it has slid on
      there = false
      again('stuck')
      set()
      return false
    }
    const stops = [
      client.input.onTick(() => {
        if (there || problem || failure) return
        if (rest) {
          if (!--rest) set()
          return
        }
        try { bot.emit('physicsTick') } catch (error) { failure = { error } }
        // the plugin already goes to the best that it has found so far
        if (searching || problem) bot.clearControlStates()
        if (searching) this.searched++
        if (lost && !bot.isGliding) {
          lost = false
          again('stuck')
          set()
        }
        const { x, y, z } = player.position, moves = Math.hypot(x - from.x, y - from.y, z - from.z) >= STILL
        from = player.position
        idle = moves || searching || hands.work || (now && this.isIn(goal)) ? 0 : idle + 1
        if (idle < IDLE) return
        // the plugin waits for what does not come: for the ground, or the edge of a block that is gone
        idle = 0
        again('stuck')
        set()
      }),
      client.events.on('blockChange', ({ position }) => { bot.emit('blockUpdate', { type: -1, position }, { type: 0 }) })
    ]
    // the plugin plans again only when the door is on its way: not when it was under the feet
    bot.on('goal_reached', reached).on('path_update', planned).on('path_reset', again).on('doorTurned', set)
    try {
      if (!problem) set()
      await client.until(arrived, `the player to get to ${name}`, { ...wait, ticks })
    } finally {
      for (const stop of stops) stop()
      bot.off('goal_reached', reached).off('path_update', planned).off('path_reset', again).off('doorTurned', set)
      // lets go of the keys too
      bot.pathfinder.setGoal(null)
      await hands.end()
      tell('pathChange', { path: [], isComplete: false })
    }
  }

  /** Why the player can not walk now. */
  private hindrance (): string | undefined {
    const { state: { player, screen: { window } } } = this.client
    if (player.dead) return 'The player is dead'
    if (player.bed) return 'The player sleeps'
    if (player.riding && !(this.movements.allowBoats && player.riding.driver && BOAT.test(this.client.entities.get(player.riding.entityId)?.type ?? ''))) return 'The player rides something'
    if (player.abilities.flying && !this.movements.allowFlying) return 'The player flies'
    // it takes tools and blocks out of the inventory
    return window && !this.hands.work ? `Close the screen ${window.type} first` : undefined
  }

  /** Who has stopped swimming sinks, and a flight may end half a block lower. */
  private isIn (goal: Goal): boolean {
    const { client: { player: { position: { x, y, z } }, state: { player: { inWater, abilities: { flying } } } } } = this
    return (inWater ? [0.01, 1.01, 2.01] : flying ? [0, 0.5] : [0.01]).some(up => goal.isEnd({ x: Math.floor(x), y: Math.floor(y + up), z: Math.floor(z) }))
  }

  /** Who stands on a slab is in its cell, but the search has it in the one above. */
  private goalAt (to: Vec3, range: number, now?: () => Vec3 | undefined): Goal & Vec3 {
    let goal = new pathfinding.goals.GoalNear(to.x, to.y, to.z, range), near = (cell: Cell) => goal.isEnd(cell)
    const isLow = (cell: Cell) => { const top = Math.max(0, ...this.bot.blockAt(cell)!.shapes!.map(shape => shape[4]!)); return top > 0 && top < 1 }
    // in a boat nobody is there yet
    const isEnd = (cell: Cell & { boat?: boolean }) => { if (cell.boat) return false; const below = { x: cell.x, y: cell.y - 1, z: cell.z }; return near(cell) || (near(below) && isLow(below)) }
    // a glide aims there
    const aim: Goal & Vec3 = { ...to, heuristic: cell => goal.heuristic(cell), isEnd, isValid: () => true, hasChanged: () => {
      const at = now?.(), moved = at ? Math.hypot(at.x - aim.x, at.y - aim.y, at.z - aim.z) : 0
      // a step aside counts only for who has got there
      if (!at || !moved || (moved < MOVED && !this.isIn(aim))) return false
      Object.assign(aim, at)
      goal = new pathfinding.goals.GoalNear(at.x, at.y, at.z, range)
      return true
    } }
    return aim
  }
}
