// The ways that `goto` goes. A search takes several ticks; a long way comes in parts, and the next part is searched while the player walks.
import type { Cell, Goal, Move, Movements, Search, Way } from 'mineflayer-pathfinder'
import type { Bot } from './bot.ts'

/** After so many ticks the player goes the part that is found, when that brings it nearer. */
const PATIENCE = 10
/** So many ticks the search for one part may take. */
const MOST = 160
/** A part brings the player at least so many blocks nearer. */
const PART = 12
/** So many steps before the end of a part the next one is searched. */
const AHEAD = 40
/** With so many steps left a part of the next one has to do. */
const RUSH = 8
/** So many ticks later it tries again to go on from there: the server may have sent more of the world. */
const LATER = 20

interface Thought { slices: Iterator<Search, never>, ticks: number, /** From its start to the goal. */ far: number }

export class Planner {
  private readonly bot: Bot
  private readonly movements: Movements
  private thought: Thought | undefined
  private ready: Way | undefined
  /** The last step of a part, as the search knows it. */
  private end: Move | undefined
  private rest = 0
  /** Whether the world ends before the goal does: then a part ends where the world does. */
  isOutside!: () => boolean

  constructor (bot: Bot, movements: Movements) {
    this.bot = bot
    this.movements = movements
  }

  /** The player stands, and waits for a way. */
  get isThinking (): boolean { return this.thought !== undefined && !this.end }
  /** The way that it has given is a part. */
  get hasMore (): boolean { return this.end !== undefined }

  /** For the plugin, which asks once for a goal: no steps as long as there is no way. */
  readonly give = (_: Movements, goal: Goal): Way => {
    const { ready } = this
    this.ready = undefined
    if (ready) return ready
    this.end = undefined
    this.thought = this.begin(goal)
    return this.think() ?? { status: 'partial', path: [] }
  }

  /** The way has ended. */
  forget (): void { this.thought = this.ready = this.end = undefined }

  /** One more tick for the way that is waited for. Whether the plugin can ask for it now. */
  thinks (): boolean {
    this.ready = this.think()
    return this.ready !== undefined
  }

  /** On a part of the way: searches the next one, and puts it on the end. Whether it has. */
  goesOn (way: Cell[], goal: Goal): boolean {
    if (!this.end || !way.length || way.length > AHEAD || (this.rest && --this.rest)) return false
    this.thought ??= this.begin(goal, this.end)
    const next = this.think(way.length > RUSH)
    if (next?.status === 'success') way.push(...next.path)
    else if (next) this.rest = LATER
    return next?.status === 'success'
  }

  private begin (goal: Goal, startMove?: Move): Thought {
    const { bot, movements } = this
    this.rest = 0
    return { slices: bot.pathfinder.getPathFromTo(movements, bot.entity.position, goal, startMove && { startMove }), ticks: 0, far: goal.heuristic(startMove ?? bot.entity.position) }
  }

  /** The way, or why there is none, when that is known. */
  private think (hasTime = false): Way | undefined {
    const thought = this.thought!, { value: { result, astarContext: { bestNode: { data, h } } } } = thought.slices.next(), ticks = ++thought.ticks
    const isPart = thought.far - h >= PART && !data.boat && !data.fly && !data.glide
    if (result.status === 'partial' && !(isPart && ticks >= PATIENCE && !hasTime)) {
      if (ticks < MOST) return undefined
      this.thought = undefined
      return { status: 'timeout', path: [] }
    }
    this.thought = undefined
    const goesPart = result.status === 'partial' || (result.status === 'noPath' && isPart && this.isOutside())
    // when there is no next part, the end of this one stays
    if (goesPart) this.end = data
    else if (result.status === 'success') this.end = undefined
    return goesPart ? { status: 'success', path: result.path } : result
  }
}
