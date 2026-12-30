// Goes somewhere with mineflayer-pathfinder: it plans the way and says which keys to press, and the physics does the moving.
import pathfinding, { type Cell, type Goal } from 'mineflayer-pathfinder'
import { Bot } from './bot.ts'
import type { Client } from './client.ts'
import { Dangers } from './dangers.ts'
import { ROCKET } from './glide.ts'
import { awayFrom, goalAmong, goalAt, isIn } from './goals.ts'
import { BOAT, Hands } from './hands.ts'
import { OnFoot } from './on-foot.ts'
import type { Nearby } from './player.ts'
import { stepsOf } from './path-steps.ts'
import { Planner } from './planner.ts'
import { WaterDrop } from './water-drop.ts'
import { ActionError } from '../errors.ts'
import { Vec3 as Vector3 } from 'vec3'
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
/** So often it looks whether a mob has come near its way, in ticks. */
const LOOKS = 10
/** So many steps ahead. */
const AHEAD = 24
/** Who follows and finds no way tries again after so many ticks. */
const LATER = 40
/** Who has hopped stands after so many ticks. */
const LANDS = 10
/** So often it waits so long for more of the world, where that ends. */
const WAITS = 3
/** So many cells are searched in a tick: about 30 ms. By the clock the way would depend on how busy the computer is. */
const CELLS = 500

const cellOf = ({ x, y, z }: Vec3): Vec3 => ({ x: Math.floor(x), y: Math.floor(y), z: Math.floor(z) })

export interface GotoOptions extends Nearby {
  /** It runs where the way is straight. Default: true. */
  sprint?: boolean
  /** It jumps over gaps: of one block, and when it may sprint of up to three, slantwise too, and further down. Default: false. */
  jumpGaps?: boolean
  /** The highest drop, in blocks: more than 3, which is the default, hurts. Into water it is any. */
  maxDrop?: number
  /** It goes around mobs and other players, as they stand when it looks for the way. Default: false. */
  avoidEntities?: boolean
  /** It keeps away from mobs that attack, from each kind as far as it takes, looks for another way when one comes near, and runs from a creeper that is about to blow up. Default: false. */
  avoidMobs?: boolean
  /** It drops from any height, up to 60 blocks, when it has a bucket of water: it pours that out under itself, and takes it back. Not in the Nether. Default: false. */
  pourWater?: boolean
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

/** For who walks to build something. */
export interface BuildLimits {
  /** Where it may put a block for its way. */
  mayBuild?: (at: Vec3) => boolean
  /** It has put one there. */
  builds?: (at: Vec3) => void
}

/** More than the plugin lets a step cost. */
const NEVER = 1000

export class Walker {
  readonly bot: Bot
  private readonly hands: Hands
  private readonly client: Client
  private readonly movements: OnFoot
  private readonly dangers: Dangers
  private readonly waterDrop: WaterDrop
  private readonly planner: Planner

  constructor (client: Client) {
    const foresight = client.internals.physics?.foresee?.()
    if (!foresight) throw new ActionError('not_possible', 'The client has no physics that walks')
    this.client = client
    this.hands = new Hands(client)
    this.bot = new Bot(client, foresight, this.hands)
    pathfinding.pathfinder(this.bot)
    Object.assign(this.bot.pathfinder, { thinkTimeout: Infinity, tickTimeout: Infinity, tickNodes: CELLS, bestHarvestTool: () => null })
    this.bot.pathfinder.now = () => Number(client.state.player.tick) * TICK
    this.movements = new OnFoot(this.bot, this.hands, client.state.world)
    this.bot.pathfinder.setMovements(this.movements)
    this.dangers = new Dangers(client)
    this.planner = new Planner(this.bot, this.movements)
    this.bot.pathfinder.getPathTo = this.planner.give
    this.waterDrop = this.movements.waterDrop = new WaterDrop(client, this.bot, this.hands)
  }

  walk (to: Vec3, options: GotoOptions): Promise<void> { return this.go(goalAt(this.client, this.bot, to, options.range ?? 0), options) }

  /** To the one of these cells that is the shortest way. */
  walkToOne (cells: readonly Vec3[], options: GotoOptions, limits: BuildLimits): Promise<void> { return this.go(goalAmong(this.bot, cells), options, undefined, limits) }

  /** Where the entity is, as long as it is there. */
  async follow (entityId: bigint, options: GotoOptions): Promise<void> {
    const { entities } = this.client, at = () => {
      const entity = entities.get(entityId)
      return entity && !entity.dying ? cellOf(entity.position) : undefined
    }, from = at()
    if (!from) throw new ActionError('not_possible', `There is no entity ${entityId}`)
    await this.go(goalAt(this.client, this.bot, from, options.range ?? 2, at), options, at)
  }

  /** With `now` it goes after what is there, and does not end while that gives a cell. */
  private async go (goal: Goal & Vec3, { range: _, sprint = true, jumpGaps = false, maxDrop = 3, avoidEntities = false, avoidMobs = false, pourWater = false, dig = false, build, openDoors = false, boats = false, fly = false, glide = false, ticks = Infinity, ...wait }: GotoOptions, now?: () => Vec3 | undefined, { mayBuild, builds }: BuildLimits = {}): Promise<void> {
    Object.assign(this.movements, { allowSprinting: sprint, allowParkour: jumpGaps, dangers: avoidMobs ? this.dangers : undefined, allowEntityDetection: avoidEntities, entityCost: AROUND, dig, build: build !== undefined, opens: openDoors, allowBoats: boats, pickUpBoat: false, allowFlying: fly && this.client.state.player.abilities.mayFly, allowGliding: glide && !this.client.state.player.abilities.mayFly && this.bot.wears() })
    this.waterDrop.begin(pourWater, maxDrop)
    this.movements.exclusionAreasPlace = mayBuild ? [({ position }) => mayBuild(position) ? 0 : NEVER] : []
    this.hands.begin(wait, build, builds)
    this.bot.glides = this.movements.allowGliding
    const { client, bot, hands, dangers, waterDrop, planner, client: { state: { player } } } = this, name = blockKey(goal)
    let way: Cell[] = [], aim: Goal = goal
    const set = () => {
      way = []
      bot.pathfinder.setGoal(aim, !!now && aim === goal)
    }
    /** What the plugin has failed at: in the tick nobody would catch it. */
    let failure: { error: unknown } | undefined
    planner.isOutside = () => !bot.blockAt(goal)
    let there = false, lost = false, stuck = 0, idle = 0, rest = 0, waits = 0, flees = false, from = player.position, steps = 0, problem = this.hindrance()
    const reached = () => { if (!flees) there = true }
    /** Who follows tries again later, and so does who waits for more of the world. */
    const fails = (why: string) => {
      if (flees) return
      if (now || (planner.isOutside() && ++waits < WAITS)) {
        rest = LATER
        stuck = 0
        bot.pathfinder.setGoal(null)
      } else problem ??= planner.isOutside() ? `${why} in the world that the server has sent` : why
    }
    const { tell } = client.internals.events
    const showWay = (path: readonly Cell[], isComplete: boolean) => { tell('pathChange', { path: stepsOf(player.position, path), isComplete }) }
    const planned = ({ status, path }: { status: string, path: Array<Cell & { glide?: object }> }) => {
      showWay(path, status === 'success' && !planner.hasMore)
      way = path
      if (path.length) waits = 0
      // the rockets first: nobody opens the inventory in the air
      if (path.some(({ glide }) => glide) && client.inventory.count(ROCKET)) hands.take(ROCKET).catch(() => {})
      // it comes down somewhere
      if (status === 'noPath' && bot.isGliding) lost = true
      else if (status === 'noPath') fails(`There is no way to ${name}`)
      if (status === 'timeout') fails(`It takes too long to find a way to ${name}`)
    }
    const again = (reason: string) => { if (!(reason === 'goal_missed' && planner.hasMore) && (reason === 'stuck' || reason === 'goal_missed' || reason === 'dig_error' || reason === 'place_error') && ++stuck === TRIES) fails(`The player gets stuck on the way to ${name}`) }
    /** From a creeper that blows up soon, and then on; around the others. */
    const keepAway = () => {
      const blasts = dangers.blasts(flees)
      if (blasts.length && !flees) {
        flees = true
        aim = awayFrom(blasts)
        set()
      } else if (!blasts.length && (flees || (player.onGround && !planner.isThinking && dangers.hasChanged(way.slice(0, AHEAD))))) {
        flees = false
        aim = goal
        set()
      }
    }
    const arrived = () => {
      if (failure) throw failure.error
      problem ??= this.hindrance()
      if (problem) throw new ActionError('not_possible', problem)
      if (now) return !now()
      const { velocity: { x, z } } = player
      if (!there || Math.hypot(x, z) >= STILL || !(player.onGround || player.inWater || player.abilities.flying)) return false
      if (isIn(client, goal)) return true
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
        if (avoidMobs && Number(player.tick) % LOOKS === 0) keepAway()
        if (waterDrop.acts(way[0])) {
          bot.clearControlStates()
          return
        }
        try {
          // the plugin takes a new way when it asks again; also at the end of a part, when the next one is not there yet
          if (planner.isThinking ? planner.thinks() : planner.hasMore && !way.length && !hands.work) set()
          bot.emit('physicsTick')
        } catch (error) { failure = { error } }
        waterDrop.falls()
        if (planner.isThinking || problem) bot.clearControlStates()
        else if (!flees && planner.goesOn(way, goal)) showWay(way, !planner.hasMore)
        if (lost && !bot.isGliding) {
          lost = false
          again('stuck')
          set()
        }
        // who only hops does not get on
        const { x, y, z } = player.position, moves = way.length !== steps || Math.hypot(x - from.x, (y - from.y) / 2, z - from.z) >= 1
        if (moves) [from, steps] = [player.position, way.length]
        idle = moves || planner.isThinking || hands.work || flees || (now && isIn(client, goal)) ? 0 : idle + 1
        if (idle < IDLE) return
        // the plugin waits for what does not come: for the ground, or the edge of a block that is gone
        idle = 0
        again('stuck')
        // from the ground: who hops is in a cell over it
        bot.pathfinder.setGoal(null)
        rest = LANDS
      }),
      client.events.on('blockChange', ({ position: { x, y, z } }) => { bot.emit('blockUpdate', { type: -1, position: new Vector3(x, y, z) }, { type: 0 }) })
    ]
    // the plugin plans again only when the door is on its way: not when it was under the feet
    bot.on('goal_reached', reached).on('path_update', planned).on('path_reset', again).on('doorTurned', set).on('noBucket', set)
    try {
      if (!problem) set()
      await client.until(arrived, `the player to get to ${name}`, { ...wait, ticks })
    } finally {
      for (const stop of stops) stop()
      bot.off('goal_reached', reached).off('path_update', planned).off('path_reset', again).off('doorTurned', set).off('noBucket', set)
      // lets go of the keys too
      bot.pathfinder.setGoal(null)
      planner.forget()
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
}
