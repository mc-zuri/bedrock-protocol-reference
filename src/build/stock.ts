// What a building takes, what of it the player has, and how it gets more out of chests.
import { isFailure } from '../errors.ts'
import type { Client } from '../client/client.ts'
import type { Near } from '../client/entities.ts'
import type { Wait } from '../client/waiter.ts'
import type { Walker } from '../client/walking.ts'
import type { Item } from '../protocol/items.ts'
import type { Vec3 } from '../protocol/packets.ts'
import type { MissingItem } from '../state/craft-plan.ts'
import { blockKey } from '../state/world.ts'
import type { Board } from './board.ts'
import { itemLabel, itemsFor, type Survey, type Task } from './survey.ts'

/** So near it opens a chest. */
const NEAR = 3
/** The slots that stay free, for what it breaks. */
const FREE = 2

/** The ticks until it looks again whether a chest is free. */
const BUSY = 10
/** So far it goes for what lies on the ground, and waits there so many ticks: nobody picks up what has just come. */
const DROPPED = 12, PICKS_UP = 40

interface Need { label: string, count: number, test: (item: Item) => boolean }

export class Stock {
  /** The cells for which there is nothing, also in the chests. */
  readonly lacks = new Set<Task>()
  private readonly client: Client
  private readonly walker: Walker
  private readonly survey: Survey
  private readonly chests: readonly Vec3[]
  private readonly board: Board
  /** Who builds, on the board. */
  private readonly who: object
  /** What lies where nobody gets it. */
  private readonly lost = new Set<bigint>()
  private readonly labels = new Map<Task, string>()
  /** What each chest does not have. */
  private readonly empty: Array<Set<string>>

  constructor (client: Client, walker: Walker, survey: Survey, chests: readonly Vec3[], board: Board, who: object) {
    this.board = board
    this.who = who
    this.client = client
    this.walker = walker
    this.survey = survey
    this.chests = chests
    this.empty = chests.map(() => new Set())
  }

  private labelOf (task: Task): string {
    const known = this.labels.get(task) ?? itemLabel(task)
    this.labels.set(task, known)
    return known
  }

  has (task: Task): boolean { return this.client.inventory.count(this.survey.isFor(task)) > 0 }
  /** No chest has it. */
  private isOut (task: Task): boolean { return this.empty.every(labels => labels.has(this.labelOf(task))) }

  /** What lies near and would do, the nearest first: what the player broke comes from there again. */
  private lying (task: Task): Near[] {
    const test = this.survey.isFor(task)
    return this.client.entities.near(({ item }) => item !== undefined && test(item), DROPPED).filter(({ id }) => !this.lost.has(id))
  }

  /** Whether the player has it, or may get it. */
  mayHave (task: Task): boolean { return this.has(task) || this.lying(task).length > 0 || !this.isOut(task) }

  /** Gets it from the ground, else from a chest. */
  async get (task: Task, wait: Wait): Promise<void> {
    const [near] = this.lying(task)
    if (!near) return this.fetch(wait)
    const { x, y, z } = near.entity.position
    try {
      await this.walker.walk({ x: Math.floor(x), y: Math.floor(y), z: Math.floor(z) }, { ...wait, range: 1, openDoors: true })
      await this.client.until(() => this.has(task), 'what lies there', { ...wait, ticks: PICKS_UP })
    } catch (error) {
      if (!isFailure(error)) throw error
      this.lost.add(near.id)
    }
  }

  /** What the open cells still take. */
  private needs (): Need[] {
    const { survey } = this, needs = new Map<string, Need>()
    for (const task of survey.tasks) {
      const state = survey.judge(task), count = state === 'add' ? 1 : state === 'place' || state === 'dig' ? itemsFor(task) : 0
      if (!count || survey.skipped.has(task)) continue
      const label = this.labelOf(task), need = needs.get(label) ?? { label, count: 0, test: survey.isFor(task) }
      need.count += count
      needs.set(label, need)
    }
    return [...needs.values()]
  }

  /** What all players together do not have. */
  missing (): MissingItem[] {
    return this.needs().flatMap(({ label, count, test }) => { const more = count - this.board.count(test); return more > 0 ? [{ name: label, items: [label.replace(/\[.*/, '')], count: more }] : [] })
  }

  /** Goes to the nearest chest that may have something that is missing, and takes all that is needed. */
  private async fetch (wait: Wait): Promise<void> {
    const { client, client: { inventory, player: { position } }, chests, empty, board, who } = this
    // each player takes its part
    const missing = this.needs().map(need => ({ ...need, count: Math.ceil(need.count / board.size) })).filter(({ count, test }) => inventory.count(test) < count), out = missing.filter(({ test }) => !inventory.count(test))
    const far = (i: number) => { const { x, y, z } = chests[i]!; return Math.hypot(x - position.x, y - position.y, z - position.z) }
    const nearest = [...chests.keys()].filter(i => out.some(({ label }) => !empty[i]!.has(label))).sort((a, b) => far(a) - far(b))[0]
    if (nearest === undefined) return
    const at = chests[nearest]!, none = empty[nearest]!
    if (!board.open(who, blockKey(at))) { await client.wait(BUSY, wait); return }
    try {
      await this.walker.walk(at, { ...wait, range: NEAR, openDoors: true })
      const screen = await client.openBlock(at, 'container', wait)
      try {
        for (const { label, count, test } of [...out, ...missing.filter(need => !out.includes(need))]) {
          const there = screen.items(test).reduce((sum, { item }) => sum + item.count, 0), room = this.room(test), more = Math.min(there, room, count - inventory.count(test))
          if (more > 0) await screen.withdraw(test, more, wait)
          if (more >= there) none.add(label)
        }
      } finally { await client.internals.screens.leave() }
    } catch (error) {
      if (!isFailure(error)) throw error
      // nobody gets there, or it does not open
      for (const { label } of missing) none.add(label)
    } finally { board.close(who) }
  }

  /** For so many more of an item the player has room. */
  private room (test: (item: Item) => boolean): number {
    const { client: { inventory, state: { globals: { items } } } } = this, own = inventory.items(), some = own.find(({ item }) => test(item))?.item, size = some ? items.stackSize(some.name) : 64
    const free = 36 - own.length
    return own.reduce((sum, { item }) => sum + (test(item) ? size - item.count : 0), 0) + Math.max(0, some ? free - FREE : free) * size
  }
}
