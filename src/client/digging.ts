// Breaking a block.
import { ActionError } from '../errors.ts'
import type { Client } from './client.ts'
import type { Wait } from './waiter.ts'
import { SwingSource, swingArm } from '../protocol/codecs/animate.ts'
import type { BlockFace } from '../protocol/enums.ts'
import type { Item } from '../protocol/items.ts'
import type { Vec3 } from '../protocol/packets.ts'
import { digSpeed, harvests } from '../state/dig.ts'
import type { Stack } from '../state/inventory.ts'
import type { Digging } from '../state/player.ts'
import { inHand } from '../state/using.ts'
import { blockKey, blockName, runtimeIdAt } from '../state/world.ts'
import { eyesOf, REACH } from './crosshair.ts'
import { add, middleOf, subtract } from './look.ts'
import { breaksAtOnce, BREAKS_IN_TICK, speedAt, WHOLE } from './systems/mine.ts'

/** Of a block that is still being broken. */
const GOES_ON: ReadonlySet<Digging['stage']> = new Set<Digging['stage']>(['start', 'next', 'go on'])

const isDug = (block: string): boolean => !/^((.*_)?air|(flowing_)?(water|lava))(\[|$)/.test(block)

export class Digger {
  private readonly client: Client
  private stopped = false

  constructor (client: Client) { this.client = client }

  private runtimeIdAt (position: Vec3): number | undefined { return runtimeIdAt(this.client.state.world, position) }

  /** With its states: a block that gets another one is no longer the same. */
  private blockAt (position: Vec3): string | undefined {
    const id = this.runtimeIdAt(position)
    return id === undefined ? undefined : blockName(this.client.state.world, id)
  }

  /** The ticks that a block takes with what is in the hand, as the player is now: 0 is at once, and Infinity never. */
  time (position: Vec3): number {
    const id = this.runtimeIdAt(position)
    if (id === undefined || !isDug(this.blockAt(position)!)) return Infinity
    return breaksAtOnce(this.client, id) ? 0 : Math.ceil(WHOLE / speedAt(this.client, position))
  }

  /** Whether the player can break a block from where it is. */
  can (position: Vec3): boolean {
    const { x, y, z } = subtract(add(position, { x: 0.5, y: 0.5, z: 0.5 }), eyesOf(this.client.state))
    return Math.hypot(x, y, z) <= REACH && this.time(position) < Infinity
  }

  /** The item of the player that is best for a block: of those that get out what it drops, or else of all, the fastest. What is in the hand, when none is better. */
  bestTool (position: Vec3): Stack | undefined {
    const { client, client: { state } } = this, id = this.runtimeIdAt(position)
    if (id === undefined || !isDug(this.blockAt(position)!)) throw new ActionError('not_possible', `There is no block at ${blockKey(position)}`)
    if (breaksAtOnce(client, id)) return undefined
    /** What never breaks the block gets nothing out of it. */
    const worth = (item: Item | undefined): [number, number] => {
      const speed = digSpeed(state, id, item) ?? 0
      return [Number(speed > 0 && harvests(state, id, item)), speed]
    }
    let best: Stack | undefined, [drops, speed] = worth(inHand(state))
    for (const stack of client.inventory.items()) {
      const [also, fast] = worth(stack.item)
      if (also > drops || (also === drops && fast > speed)) [best, drops, speed] = [stack, also, fast]
    }
    return best
  }

  stop (): void { this.stopped = true }

  /** Hits a block until something is done, and does not break it. */
  async hit (position: Vec3, face: BlockFace, done: () => boolean, what: string, wait: Wait): Promise<void> {
    const { client, client: { state: { player } } } = this
    await client.until(() => !player.digging, 'the last block to be let go', wait)
    const ticks = this.time(position)
    if (ticks <= 1 || ticks === Infinity) throw new ActionError('not_possible', `There is no block at ${blockKey(position)} that a hit would leave`)
    client.internals.interaction.lookAt(add(position, middleOf(face)))
    client.send('animate', swingArm(player.entityId, SwingSource.Mine))
    player.digging = { position, face, stage: 'start' }
    // the server has to hear of it
    await client.until(() => player.digging?.stage !== 'start', 'the hit', wait)
    player.digging = { position, face, stage: 'let go', progress: 0 }
    await client.until(done, what, wait)
  }

  async dig (position: Vec3, face: BlockFace, wait: Wait): Promise<void> {
    const { client } = this, { player, world: { breaking }, globals: { version: { protocol } } } = client.state, key = blockKey(position)
    if (player.digging && GOES_ON.has(player.digging.stage)) throw new ActionError('not_possible', `The player digs already, at ${blockKey(player.digging.position)}`)
    // the input has yet to say that the last block is let go
    if (player.digging) await client.until(() => !player.digging, 'the last block to be let go', wait)
    const block = this.blockAt(position)
    if (!block || !isDug(block)) throw new ActionError('not_possible', `There is no block at ${key}`)
    client.internals.interaction.lookAt(add(position, middleOf(face)))
    breaking.delete(key)
    this.stopped = false
    const is = (stage: Digging['stage'], progress?: number) => { player.digging = { position, face, stage, progress } }
    const isGoing = () => player.digging?.stage === 'go on'
    const gone = () => {
      if (this.stopped) throw new ActionError('cancelled', `The digging of ${block} has been stopped`)
      return this.blockAt(position) !== block
    }
    const early = protocol < BREAKS_IN_TICK ? 0 : 1, speed = () => speedAt(client, position), id = this.runtimeIdAt(position)!
    // how much of it was broken before the last tick, and what that one has broken
    let broken = 0, last = 0, ticks = 0
    client.send('animate', swingArm(player.entityId, SwingSource.Mine))
    try {
      if (breaksAtOnce(client, id)) is('at once')
      else if (early && speed() >= WHOLE) is('start and end')
      else {
        const known = digSpeed(client.state, id)
        if (known === 0) throw new ActionError('not_possible', `Nothing breaks ${block}`)
        is('start')
        const isDone = () => {
          if (gone()) return true
          if (!ticks++) return false
          broken += last
          last = speed()
          return broken + last * (1 + early) >= WHOLE
        }
        if (known === undefined) await client.until(() => gone() || breaking.has(key), `the server to say how hard ${block} is`, wait)
        await client.until(isDone, block, { ...wait, ticks: wait.ticks ?? Infinity })
        if (!gone()) is('end')
      }
      await client.until(gone, `${block} to break`, wait)
    } finally {
      // the tick that lets go does not count
      if (isGoing()) is('let go', Math.min(1, broken))
    }
  }
}
