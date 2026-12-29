// What the player does with its hands on the way that `goto` goes: it digs and builds.
import type { Client } from './client.ts'
import { eyesOf, lookedAt } from './crosshair.ts'
import { Digger } from './digging.ts'
import { Gear } from './gear.ts'
import { add, faceAlong, faceTowards, subtract } from './look.ts'
import { breaksAtOnce } from './systems/mine.ts'
import type { Wait } from './waiter.ts'
import { ActionError } from '../errors.ts'
import { SwingSource } from '../protocol/codecs/animate.ts'
import type { BlockFace } from '../protocol/enums.ts'
import type { Item } from '../protocol/items.ts'
import type { Vec3 } from '../protocol/packets.ts'
import { digSpeed } from '../state/dig.ts'
import { doorAt } from '../state/door.ts'
import { itemTest, type Match } from '../state/inventory.ts'
import { feetOf } from '../state/player.ts'
import { isLiquid, takesClick } from '../state/use-item.ts'
import { inHand } from '../state/using.ts'
import { blockKey, changeBlock } from '../state/world.ts'

/** Of entities and items. */
export const BOAT = /(^|_)boat$/
/** These fall when nothing is under them. */
export const FALLS = /^((red_|suspicious_)?sand|(suspicious_)?gravel|.*concrete_?powder|(.*_)?anvil|dragon_egg)$/
/** A block that is there again, or gone again, after so many times stays so. */
const TIMES = 3
const TICK = 50
const SNEAKS = 2

export class Hands {
  /** What they do now, until that has ended. */
  work: Promise<unknown> | undefined
  private stops = new AbortController()
  private wait: Wait = {}
  /** Whether an item is one to build with. */
  private builds: (item: Item) => boolean = itemTest('')
  private built: ((at: Vec3) => void) | undefined
  /** How often each cell was changed on this way. */
  private readonly changed = new Map<string, number>()
  /** By runtime id, in ms. */
  private readonly times = new Map<number, number>()
  private readonly client: Client
  private readonly digger: Digger
  private readonly gear: Gear

  constructor (client: Client) {
    this.client = client
    this.digger = new Digger(client)
    this.gear = new Gear(client)
  }

  /** A new way, which `wait` ends: `build` are the items to build with. */
  begin (wait: Wait, build?: Match, built?: (at: Vec3) => void): void {
    this.built = built
    const { blocksByName } = this.client.state.globals.registry, test = itemTest(build ?? '')
    this.wait = wait
    this.builds = item => !!(item.blockId ?? blocksByName[item.name]) && !FALLS.test(item.name) && test(item)
    this.changed.clear()
  }

  async end (): Promise<void> {
    this.stop()
    await this.work
  }

  stop (): void { this.stops.abort() }

  private busy<T> (act: (wait: Wait) => Promise<T>): Promise<T> {
    const { signal } = this.wait
    if (this.stops.signal.aborted) this.stops = new AbortController()
    const doing = act({ ...this.wait, signal: AbortSignal.any([this.stops.signal, ...signal ? [signal] : []]) })
    const work = this.work = Promise.allSettled([this.work, doing]).then(() => { if (this.work === work) this.work = undefined })
    return doing
  }

  private changes (at: Vec3): void {
    const key = blockKey(at), times = (this.changed.get(key) ?? 0) + 1
    if (times > TIMES) throw new ActionError('not_possible', `The block at ${key} does not stay as the player makes it`)
    this.changed.set(key, times)
  }

  /** The side of a block that the player sees. */
  private faceOf (at: Vec3): BlockFace { return faceAlong(subtract(eyesOf(this.client.state), add(at, { x: 0.5, y: 0.5, z: 0.5 }))) }

  /** Clicks on a door or a gate. */
  open (at: Vec3): Promise<void> {
    return this.busy(async wait => {
      const { client, client: { state, world } } = this, before = world.runtimeIdAt(at)
      this.changes(at)
      // who sneaks would build on it
      await client.until(() => takesClick(state, at), 'the player to stand up', wait)
      // on the leaf: the player may stand in the same cell
      const [x0, y0, z0, x1, y1, z1] = doorAt(state.world, at)!.leaf!, point = add(at, { x: (x0 + x1) / 2, y: (y0 + y1) / 2, z: (z0 + z1) / 2 })
      client.input.lookAt(point)
      const { block } = lookedAt(state)
      client.internals.interaction.clickBlock(at, block && blockKey(block.position) === blockKey(at) ? block.face : faceAlong(subtract(eyesOf(state), point)))
      await client.until(() => world.runtimeIdAt(at) !== before, `the door at ${blockKey(at)} to move`, wait)
    })
  }

  take (name: string): Promise<void> { return this.busy(wait => this.gear.wear(name, 'mainhand', wait)) }

  /** Puts the boat in the hand on the water, at a point of it, and waits for it. */
  launch (at: Vec3, point: Vec3): Promise<void> {
    return this.busy(async wait => {
      const { client, client: { entities } } = this, before = entities.near(BOAT).length
      this.changes(at)
      client.input.lookAt(point)
      client.internals.interaction.clickBlock(at)
      await client.until(() => entities.near(BOAT).length > before, `the boat at ${blockKey(at)}`, wait)
    })
  }

  /** Pours the bucket in the hand out into a cell, and waits until the server has said so. The player lands in the water before that. */
  pour (cell: Vec3): Promise<void> {
    return this.busy(async wait => {
      const { client, client: { state: { world, globals: { registry } } } } = this
      let told = false
      const stop = client.events.on('blockChange', ({ position }) => { told ||= blockKey(position) === blockKey(cell) })
      client.internals.interaction.clickBlock({ x: cell.x, y: cell.y - 1, z: cell.z })
      changeBlock(world, cell, registry.blocksByName['water']!.defaultState!)
      try { await client.until(() => told, 'the water', { ...wait, ticks: client.limits.click }) } finally { stop() }
    })
  }

  /** Takes that water back. */
  scoop (cell: Vec3): Promise<void> {
    return this.busy(async wait => {
      const { client, client: { state } } = this, isWet = () => isLiquid(state, cell)
      if (!isWet()) return
      client.input.lookAt(add(cell, { x: 0.5, y: 0.5, z: 0.5 }))
      client.internals.interaction.clickBlock(cell)
      await client.until(() => !isWet(), 'the water to be in the bucket', { ...wait, ticks: client.limits.click })
    })
  }

  // Digging

  /** The player may have got another tool. */
  forgetTimes (): void { this.times.clear() }

  /** How long a block takes with the best tool that the player has. */
  digTime (position: Vec3, id: number): number {
    const known = this.times.get(id)
    if (known !== undefined) return known
    const { client, client: { state } } = this
    // what only the server knows has no shape: nobody digs it here
    const speed = breaksAtOnce(client, id) ? Infinity : digSpeed({ ...state, player: { ...state.player, onGround: true } }, id, this.digger.bestTool(position)?.item ?? inHand(state))!
    const time = Math.ceil(1 / speed) * TICK
    this.times.set(id, time)
    return time
  }

  /** Breaks a block with the best tool. */
  dig (at: Vec3): Promise<void> {
    return this.busy(async wait => {
      this.changes(at)
      const best = this.digger.bestTool(at)
      if (best) await this.gear.wear(item => item === best.item, 'mainhand', wait)
      await this.digger.dig(at, this.faceOf(at), wait)
    })
  }

  // Building

  count (): number { return this.client.inventory.items().reduce((sum, { item }) => sum + (this.builds(item) ? item.count : 0), 0) }

  /** Places a block to build with against another one, on the side of `cell`. Under who jumps it comes when they are high enough. */
  place (against: Vec3, cell: Vec3): Promise<void> {
    return this.busy(async wait => {
      const { client, client: { state, state: { player, input, world } } } = this, face = faceTowards(against, cell)!, key = blockKey(cell)
      this.changes(cell)
      await this.gear.wear(this.builds, 'mainhand', wait)
      // who sneaks builds on a chest, and does not open it
      if (takesClick(state, against)) {
        await client.until(() => !takesClick(state, against), 'the player to sneak', wait)
        // the server has to know it too
        await client.wait(SNEAKS, wait)
      }
      const before = client.world.runtimeIdAt(cell), jumps = input.held.jump
      if (jumps) await client.until(() => feetOf(player).y >= cell.y + 1, `the player to be over ${key}`, wait)
      const { blockId } = inHand(state)!
      client.internals.interaction.clickBlock(against, face, { source: SwingSource.Build })
      // the player lands on it before the server has said that it is there
      if (jumps && blockId) changeBlock(world, cell, blockId)
      else await client.until(() => client.world.runtimeIdAt(cell) !== before, `a block at ${key}`, wait)
      this.built?.(cell)
    })
  }
}
