// Down from any height: pours water out of a bucket under itself, lands in it, and takes it back.
import type { Cell } from 'mineflayer-pathfinder'
import type { Bot } from './bot.ts'
import type { Client } from './client.ts'
import type { Hands } from './hands.ts'
import { WATER } from './on-foot.ts'
import type { Vec3 } from '../protocol/packets.ts'
import { takesClick } from '../state/use-item.ts'
import { inHand } from '../state/using.ts'

const FULL = 'water_bucket'
/** In blocks: who falls longer is too fast to click in time. */
const DEEPEST = 60
/** From so many blocks over the floor it can be clicked. */
const REACH = 3
/** So many ticks before the landing the water comes: later it may be too late, and earlier it flows. */
const AHEAD = 2.5
/** Water goes into these, and not on them. */
const SOAKS = /leaves|roots|grate|sponge/
const NETHER = 1

export class WaterDrop {
  /** What it falls without water, in blocks. */
  highest = 3
  private allowed = false
  private readonly client: Client
  private readonly bot: Bot
  private readonly hands: Hands
  /** Where the water is that it has poured. */
  private poured: Vec3 | undefined

  constructor (client: Client, bot: Bot, hands: Hands) {
    this.client = client
    this.bot = bot
    this.hands = hands
  }

  /** A new way: whether it may on this one. */
  begin (allowed: boolean, highest: number): void {
    Object.assign(this, { allowed, highest })
    this.poured = undefined
  }

  /** Whether it can now: there is no water in the Nether. */
  get isReady (): boolean { return this.allowed && this.client.state.world.dimension !== NETHER && this.client.inventory.count(FULL) > 0 }

  /** Whether water can be poured on the floor under a cell. */
  takes (from: Cell, to: Cell): boolean {
    const floor = { x: to.x, y: to.y - 1, z: to.z }, block = this.bot.blockAt(floor)
    return from.y - to.y <= DEEPEST && !!block && !SOAKS.test(block.name) && !takesClick(this.client.state, floor) &&
      block.shapes!.length === 1 && block.shapes![0]!.every((side, i) => side === (i < 3 ? 0 : 1))
  }

  /** What it does in this tick on the way to the next step. Then the way waits. */
  acts (next: Cell | undefined): boolean {
    const { bot, hands, poured, client: { state, state: { player }, player: { position: feet } } } = this
    if (!this.allowed) return false
    if (poured) {
      if (player.onGround && !hands.work) hands.scoop(poured).catch(() => {}).finally(() => { this.poured = undefined })
      return true
    }
    if (!next || Math.floor(feet.y + 0.01) - next.y <= this.highest || WATER.test(bot.blockAt(next)?.name ?? '')) return false
    if (player.onGround) {
      if (inHand(state)?.name === FULL) return false
      // without one the way is searched again
      if (!hands.work) hands.take(FULL).catch(() => { bot.emit('noBucket') })
      return true
    }
    return false
  }

  /** In the air, after the keys of the tick: pours when it is time. */
  falls (): void {
    const { bot, client: { state, state: { player }, player: { position: { x, y, z } } } } = this, speed = -player.velocity.y
    if (!this.allowed || this.poured || player.onGround || speed <= 0 || inHand(state)?.name !== FULL) return
    const cell = { x: Math.floor(x), y: Math.floor(y), z: Math.floor(z) }
    while (y - cell.y < REACH && !bot.blockAt({ ...cell, y: cell.y - 1 })?.shapes?.length) cell.y--
    const over = y - cell.y
    if (over > Math.min(REACH, AHEAD * speed) || bot.fallen + over <= this.highest || WATER.test(bot.blockAt(cell)?.name ?? '')) return
    this.poured = cell
    this.hands.pour(cell).catch(() => {})
  }
}
