// Builds what a structure says, block by block. What is to be done it always sees in the world: a build that was stopped goes on from there.
import { ActionError, isFailure, TimeoutError } from '../errors.ts'
import type { Client } from '../client/client.ts'
import { eyesOf } from '../client/crosshair.ts'
import { Digger } from '../client/digging.ts'
import { Gear } from '../client/gear.ts'
import { add, directionOf, subtract } from '../client/look.ts'
import type { Wait } from '../client/waiter.ts'
import type { Walker } from '../client/walking.ts'
import type { BlockFace } from '../protocol/enums.ts'
import type { Vec3 } from '../protocol/packets.ts'
import type { Match } from '../state/inventory.ts'
import { MissingItemsError } from '../state/craft-plan.ts'
import { feetOf } from '../state/player.ts'
import { blockKey } from '../state/world.ts'
import { Board } from './board.ts'
import { Clicker } from './clicker.ts'
import { Clicks } from './clicks.ts'
import { Site, type Placement } from './placement.ts'
import { followsLook, otherHalf } from './rules.ts'
import { Stands } from './stands.ts'
import { Stock } from './stock.ts'
import type { Structure } from './structure.ts'
import { Survey, textOf, type Task } from './survey.ts'
import { WayOut } from './way-out.ts'

export interface BuildOptions extends Placement, Wait {
  /** What it stands on and builds against where there is nothing: it takes that away again. Default: "dirt". */
  scaffold?: Match
  /** The chests and barrels where it gets what it does not have. */
  chests?: readonly Vec3[]
  /** The scaffold of a build that was stopped: what `buildProgress` said last. */
  left?: readonly Vec3[]
  /** The same for all players who build this together. */
  board?: Board
}

/** `skipped`: what is not as in the building, and why. `left`: the scaffold that stays, in a room that is closed. */
export interface BuildResult { placed: number, broken: number, skipped: Array<{ position: Vec3, block: string, why: string }>, left: Vec3[] }

/** The ticks until what a block drops lies there. */
const DROPS = 3
/** After so many times a cell stays as it is. */
const TIMES = 4
/** So many cells count for where the player goes to. */
const NEAR = 24
/** So often scaffold is tried again that could not be taken away, */
const AGAIN = 3
/** and so often it waits for that while none of it goes away. */
const WAITS = 12
/** The ticks until it looks again what the others have done. */
const PAUSE = 5
/** From so high it falls without harm. */
const DROP = 3

export class Builder {
  private readonly client: Client
  private readonly walker: Walker
  private readonly survey: Survey
  private readonly clicks: Clicks
  private readonly stands: Stands
  private readonly stock: Stock
  private readonly wayOut: WayOut
  private readonly digger: Digger
  private readonly hands: Clicker
  private readonly gear: Gear
  private readonly options: BuildOptions
  private readonly limit: Pick<Wait, 'signal'>
  private readonly result: BuildResult = { placed: 0, broken: 0, skipped: [], left: [] }
  /** How often something has not worked at a cell. */
  private readonly fails = new Map<string, number>()
  /** How much was done when nothing could be done at a cell: later it may go. */
  private readonly rests = new Map<string, { done: number, why: string, times: number }>()
  /** Where the player does not get to, as long as nothing has changed. */
  private readonly bad = new Map<string, number>()
  private readonly board: Board
  /** How often it has waited for scaffold that it could not take away, and how much of it stood then. */
  private waits = 0
  private stood = 0
  private readonly ticks: number | undefined

  constructor (client: Client, walker: Walker, structure: Structure, { ticks, signal, ...options }: BuildOptions) {
    const { board = new Board() } = options
    this.board = board
    board.join(this, client)
    this.ticks = ticks
    const { state: { world } } = client
    this.client = client
    this.walker = walker
    this.options = options
    this.limit = { signal }
    this.survey = new Survey(world, new Site(structure, options).parts(), board.scaffold)
    for (const at of options.left ?? []) this.survey.scaffold.set(blockKey(at), at)
    this.clicks = new Clicks(world, this.survey)
    this.stands = new Stands(world, this.survey)
    this.wayOut = new WayOut(world, this.survey)
    this.stock = new Stock(client, walker, this.survey, options.chests ?? [], board, this)
    this.digger = new Digger(client)
    this.gear = new Gear(client)
    this.hands = new Clicker(client, this.clicks)
  }

  async run (): Promise<BuildResult> {
    try {
      // the others come to the board first
      if (this.options.board) await Promise.resolve()
      return await this.build()
    } finally { this.board.leave(this) }
  }

  private get done (): number { return this.board.done }

  private async build (): Promise<BuildResult> {
    const { survey, stock, result } = this
    if (!this.options.chests?.length) {
      const missing = stock.missing()
      if (missing.length) throw new MissingItemsError('the building', missing)
    }
    const { state: { player } } = this.client, end = this.ticks === undefined ? undefined : player.tick + BigInt(this.ticks)
    for (;;) {
      if (end !== undefined && player.tick >= end) throw new TimeoutError(`The building is not finished after ${this.ticks} ticks`)
      const open = survey.look().filter(task => !survey.skipped.has(task))
      this.tell(open)
      const goesOn = this.board.goesOn(this, open.filter(task => survey.stateOf(task) !== 'left').length, this.scaffold().length), step = goesOn ? this.next(open) : this.giveUp(open)
      if (!step) break
      // each step has a turn of its own: between two of them the player may eat
      await this.client.internals.turns.take(async wait => {
        // a click may have opened something
        if (this.client.state.screen.window) await this.client.internals.screens.leave()
        await step(wait)
      }, this.limit)
    }
    const missing = stock.lacks.size ? stock.missing() : []
    if (missing.length) throw new MissingItemsError('the building', missing)
    result.skipped = [...survey.skipped].filter(([task]) => survey.judge(task) !== 'done').map(([{ at, block: { name } }, why]) => ({ position: at, block: name, why }))
    result.left.push(...this.scaffold())
    return result
  }

  /** What is open then stays so. */
  private giveUp (open: readonly Task[]): undefined {
    for (const task of open) if (!['left', 'half'].includes(this.survey.stateOf(task))) this.survey.skipped.set(task, 'the players are in each other\'s way')
  }

  private tell (open: readonly Task[]): void {
    const { client, survey } = this, total = survey.tasks.length
    client.internals.events.tell('buildProgress', { done: total - open.length - survey.skipped.size, total, scaffold: this.scaffold() })
  }

  /** What still stands of it. */
  private scaffold (): Vec3[] { return [...this.survey.scaffold.values()].filter(at => !this.survey.isFree(at)) }

  // What is next

  private get eyes (): Vec3 { return eyesOf(this.client.state) }
  private rested (key: string): boolean { return this.rests.get(key)?.done === this.done }
  private rest (key: string, why: string): void { this.rests.set(key, { done: this.done, why, times: this.timesAt(key) + 1 }) }
  /** How often nothing could be done there. */
  private timesAt (key: string): number { return this.rests.get(key)?.times ?? 0 }

  /** First goes what is in the way, then the blocks from the lowest up, then what takes a click with the hand, and at last the scaffold. */
  private next (open: readonly Task[]): ((wait: Wait) => Promise<void>) | undefined {
    const { survey, clicks, board } = this, able = (task: Task) => !this.rested(task.key) && !board.isTaken(this, task.key)
    const of = (...states: string[]) => open.filter(task => states.includes(survey.stateOf(task)) && able(task))
    board.enter(this, 'building')
    const digs = of('dig').toReversed()
    if (digs.length) return this.work(digs, task => wait => this.dig(task.at, task.key, wait))
    const places = of('place', 'add').filter(task => clicks.isReady(task) && this.has(task))
    if (places.length) return this.work(this.sorted(places), task => wait => this.place(task, wait), undefined, (task, cell) => [{ cell, client: this.client }, ...this.board.cellsOf(this)].every(one => this.wayOut.isOpen(one.cell, { closed: task.at, climbs: one.client.inventory.count(this.options.scaffold ?? 'dirt') })))
    const turns = of('turn')
    if (turns.length) return this.work(turns, task => wait => this.turn(task, wait))
    const unknown = of('unknown')[0]
    if (unknown) return wait => this.approach(unknown, wait)
    const waiting = of('place', 'add').find(task => this.has(task))
    if (waiting) return this.supportFor(waiting)
    // the others may still need the scaffold
    board.enter(this, 'cleaning')
    if (!board.isEach(this, 'cleaning', 'finished')) return wait => this.pause(wait)
    const stays = this.scaffold()
    const left = stays.filter(at => !this.rested(blockKey(at)) && !board.isTaken(this, blockKey(at)) && !board.isOccupied(this, at, true)).sort((a, b) => this.timesAt(blockKey(a)) - this.timesAt(blockKey(b)) || b.y - a.y || this.far(a) - this.far(b))
    if (left.length) return this.work(left.map(at => ({ at, key: blockKey(at) }) as Task), task => wait => this.dig(task.at, task.key, wait), (from, { at }) => clicks.onto(from, at))
    if (stays.length < this.stood) this.waits = 0
    this.stood = stays.length
    // another player stands on it, or it was tried once too early
    if (stays.some(at => this.timesAt(blockKey(at)) < AGAIN) && this.waits++ < WAITS) return async wait => {
      await this.pause(wait)
      board.done++
    }
    board.enter(this, 'finished')
    if (!board.isEach(this, 'finished')) return wait => this.pause(wait)
    for (const task of open) if (survey.stateOf(task) !== 'left' && survey.stateOf(task) !== 'half' && !this.stock.lacks.has(task)) survey.skipped.set(task, this.rests.get(task.key)!.why)
    return undefined
  }

  /** Waits for what the others do, and out of their way. */
  private async pause (wait: Wait): Promise<void> {
    const { client, wayOut } = this, cell = this.cell(), out = (wayOut.isInside(cell) || this.stands.isOnScaffold(cell)) && this.stands.standIn(wayOut.around(cell))
    // where it stood something can be done now
    if (out && this.bad.get(blockKey(out)) !== this.done && await this.goes([out], wait)) this.board.done++
    await this.board.rest(this, () => client.wait(PAUSE, wait))
  }

  /** The part of the building that is this player's own: the others come there last. */
  private isMine ({ at }: Task): boolean { const { size } = this.board; return size === 1 || Math.floor(this.survey.shareAt(at) * size) === this.board.indexOf(this) }

  /** The player has it, or gets it. */
  private has (task: Task): boolean {
    if (this.stock.mayHave(task)) return true
    this.stock.lacks.add(task)
    return false
  }

  private far ({ x, y, z }: Vec3): number { const { eyes } = this; return Math.hypot(x + 0.5 - eyes.x, y + 0.5 - eyes.y, z + 0.5 - eyes.z) }

  /** The lowest first; of a layer what is in the hand, and what is far away: what is near would hide it. */
  private sorted (tasks: readonly Task[]): Task[] {
    const { mainhand } = this.client.player.equipment, held = new Set(mainhand ? tasks.filter(task => this.survey.isFor(task)(mainhand)) : [])
    return [...tasks].sort((a, b) => a.at.y - b.at.y || Number(held.has(b)) - Number(held.has(a)) || this.far(b.at) - this.far(a.at))
  }

  /** Does what it can from here, else goes to where most can be done. */
  private work (tasks: readonly Task[], act: (task: Task) => (wait: Wait) => Promise<void>, sees = (from: Vec3, task: Task) => this.clicks.from(from, task), may = (_task: Task, _from: Vec3) => true): (wait: Wait) => Promise<void> {
    const free = tasks.filter(({ at }) => !this.board.isOccupied(this, at)), open = free.length ? free : tasks, mine = open.filter(task => this.isMine(task)), all = mine.length ? mine : open
    const lowest = all[0]!, layer = all.filter(({ at }) => at.y === lowest.at.y), can = (task: Task) => !this.isInTheWay(task) && this.bad.get(this.from(task.key)) !== this.done && sees(this.eyes, task) !== undefined && may(task, this.cell()), here = layer.find(can)
    if (here) {
      this.board.claim(this, here.key)
      return act(here)
    }
    const [goal, ...others] = layer.toSorted((a, b) => this.far(a.at) - this.far(b.at)).slice(0, NEAR) as [Task, ...Task[]]
    this.board.claim(this, goal.key)
    return async wait => {
      const cells = this.stands.around(goal.at, feetOf(this.client.state.player), (key, cell) => this.board.isOccupied(this, cell) || this.bad.get(key) === this.done || this.bad.get(`${key} to ${goal.key}`) === this.done, (from, cell) => { const aim = sees(from, goal); return aim && may(goal, cell) && this.wayOut.isOpen(cell, { to: this.cell() }) ? aim : undefined }, from => others.reduce((sum, task) => sum + Number(sees(from, task) !== undefined), 1))
      if (!cells.length) { this.rest(goal.key, 'there is no place to do it from'); return }
      if (!await this.goes(cells, wait)) return
      // where it has stopped it may not see it, but from the middle of the cell
      this.survey.look()
      if (can(goal)) return
      await this.hands.toMiddle(wait)
      if (!can(goal)) this.bad.set(this.from(goal.key), this.done)
    }
  }

  private cell (): Vec3 { const { x, y, z } = feetOf(this.client.state.player); return { x: Math.floor(x), y: Math.floor(y + 0.01), z: Math.floor(z) } }

  /** From where the player is to a cell. */
  private from (key: string): string { return `${blockKey(this.cell())} to ${key}` }

  /** The body of the player is where the block goes. */
  private isInTheWay ({ at, block }: Task): boolean {
    const { x, y, z } = feetOf(this.client.state.player), other = block && otherHalf(block)
    return [at, ...other ? [add(at, directionOf(other.towards))] : []].some(cell => this.board.isOccupied(this, cell) || (x + 0.31 > cell.x && x - 0.31 < cell.x + 1 && z + 0.31 > cell.z && z - 0.31 < cell.z + 1 && y + 1.8 > cell.y && y < cell.y + 1 - 1e-3))
  }

  // Ways

  private async goes (cells: readonly Vec3[], wait: Wait): Promise<boolean> {
    const { survey, options: { scaffold = 'dirt' }, client } = this, builds = client.inventory.count(scaffold) ? scaffold : undefined
    // from a roof there may be no other way than to fall further, as far as that does no great harm: also into the floor under it, whose door is outside
    const drops = cells.some(({ y }) => y < this.cell().y) ? [DROP, DROP + Math.max(0, Math.floor((client.player.health ?? 20) / 2) - 1)] : [DROP]
    for (const maxDrop of drops) {
      try {
        await this.walker.walkToOne(cells, { ...wait, build: builds, openDoors: true, maxDrop }, { mayBuild: at => !survey.isOpen(at) && !this.board.isOccupied(this, at), builds: at => { survey.scaffold.set(blockKey(at), at) } })
        return true
      } catch (error) {
        if (!(error instanceof ActionError) || error.code !== 'not_possible') throw error
      }
    }
    for (const cell of cells) this.bad.set(blockKey(cell), this.done)
    await this.getsDown(wait)
    return false
  }

  /** On a scaffold right under a roof there is no step aside: it takes away what it stands on. */
  private async getsDown (wait: Wait): Promise<void> {
    const under = add(this.cell(), directionOf(0)), key = blockKey(under)
    if (this.stands.isOnScaffold(this.cell()) && !this.board.isTaken(this, key) && [1, 2, 3].some(down => !this.survey.isFree({ ...under, y: under.y - down }))) await this.dig(under, key, wait)
  }

  private async approach ({ at, key }: Task, wait: Wait): Promise<void> {
    try { await this.walker.walk(at, { ...wait, range: 8, openDoors: true }) } catch (error) {
      if (!(error instanceof ActionError) || error.code !== 'not_possible') throw error
    }
    if (this.survey.kindAt(at) === undefined) this.rest(key, 'the server has not sent it')
  }

  // What the hands do

  /** Counts what does not work; after some times the cell stays as it is. */
  private async tries (task: Pick<Task, 'key'> & Partial<Task>, act: () => Promise<boolean>): Promise<void> {
    let why: string
    try {
      if (await act()) this.board.done++
      // it does not see it as it should: from elsewhere it may
      else this.bad.set(this.from(task.key), this.done)
      return
    } catch (error) {
      if (!isFailure(error)) throw error
      why = error.message
    }
    const times = (this.fails.get(task.key) ?? 0) + 1, known = this.survey.byKey.get(task.key)
    this.fails.set(task.key, times)
    if (times < TIMES) return
    if (known && !this.survey.scaffold.has(task.key)) this.survey.skipped.set(known, why)
    else {
      const at = this.survey.scaffold.get(task.key)
      if (at) this.result.left.push(at)
      this.survey.scaffold.delete(task.key)
    }
  }

  private dig (at: Vec3, key: string, wait: Wait): Promise<void> {
    return this.tries({ key }, async () => {
      const aim = this.clicks.onto(this.eyes, at), best = this.digger.bestTool(at)
      if (!aim) return false
      if (best) await this.gear.wear(item => item === best.item, 'mainhand', wait)
      const { scaffold } = this.survey, before = scaffold.get(key)
      await this.digger.dig(at, aim.face, wait)
      if (before) {
        // another player may have put something there again
        if (scaffold.get(key) === before) scaffold.delete(key)
        return true
      }
      this.result.broken++
      // what it was may be needed again: it comes a little later
      await this.client.wait(DROPS, wait)
      return true
    })
  }

  private async place (task: Task, wait: Wait): Promise<void> {
    const { stock, survey, result, client } = this
    if (!stock.has(task)) { await stock.get(task, wait); return }
    await this.tries(task, async () => {
      await this.gear.wear(survey.isFor(task), 'mainhand', wait)
      if (!await this.hands.click(task.at, () => this.clicks.from(this.eyes, task), wait, { looks: followsLook(task.block) })) return false
      if (task.block.name.endsWith('_sign')) await this.hands.write(textOf(task), wait)
      // the server may say more about it: a door gets its other half
      if (otherHalf(task.block)) await client.wait(1, wait)
      if (survey.judge(task) === 'dig') throw new ActionError('refused', `the server makes another block of it: ${JSON.stringify(survey.kindAt(task.at))}`)
      result.placed++
      return true
    })
  }

  private turn (task: Task, wait: Wait): Promise<void> { return this.tries(task, () => this.hands.click(task.at, () => this.clicks.from(this.eyes, task), wait, { byHand: true, looks: task.block.name.endsWith('fence_gate') })) }

  // Scaffold

  /** A block to put it against: under it when that does, else on another side; and a pillar to there from below. */
  private supportFor (task: Task): (wait: Wait) => Promise<void> {
    const { clicks, survey, options: { scaffold = 'dirt' }, client } = this, faces: readonly BlockFace[] = clicks.facesFor(task.block)
    const rest = (why: string) => async () => { this.rest(task.key, why) }
    const isUsable = (at: Vec3) => survey.isFree(at) && !survey.isOpen(at)
    const sides = faces.map(face => subtract(task.at, directionOf(face))).filter(isUsable)
    if (!sides.length) return rest('there is nothing to put it against')
    if (!client.inventory.count(scaffold)) return rest('it takes a scaffold, and the player has nothing for that')
    let at = sides[0]!
    // down to where there is something to begin at
    while (![0, 1, 2, 3, 4, 5].some(face => clicks.isThere(add(at, directionOf(face as BlockFace))))) {
      const below = add(at, directionOf(0))
      if (!isUsable(below)) return rest('there is no room for a scaffold under it')
      at = below
    }
    const key = blockKey(at), sees = (eyes: Vec3) => clicks.against(eyes, at)
    if (this.board.isTaken(this, key)) return wait => this.pause(wait)
    if (this.fails.get(key) === TIMES) return rest('there is no room for a scaffold under it')
    if (this.rested(key)) return rest('there is no place to put a scaffold from')
    return this.work([{ at, key } as Task], () => wait => this.tries({ key }, async () => {
      await this.gear.wear(scaffold, 'mainhand', wait)
      if (!await this.hands.click(at, () => sees(this.eyes), wait)) return false
      survey.scaffold.set(key, at)
      return true
    }), sees)
  }
}
