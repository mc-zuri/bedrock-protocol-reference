// The blocks around the player, and what the player does to them.
import { ActionError } from '../errors.ts'
import type { Client } from './client.ts'
import type { Wait } from './waiter.ts'
import { SwingSource, swingArm } from '../protocol/codecs/animate.ts'
import { BlockFace, BlockLayer } from '../protocol/enums.ts'
import type { NBT, Vec3 } from '../protocol/packets.ts'
import { timeOf, type Difficulty, type SpawnPoint } from '../state/environment.ts'
import { digSpeed } from '../state/dig.ts'
import { findBlocks, type BlockMatch } from '../state/find.ts'
import { feetOf, type Digging } from '../state/player.ts'
import { blockKey, blockName, runtimeIdAt } from '../state/world.ts'
import { blockOnRay, eyesOf, outlineOf, REACH } from './crosshair.ts'
import { add, directionOf, middleOf, subtract } from './look.ts'
import { breaksAtOnce, BREAKS_IN_TICK, speedAt, WHOLE } from './systems/mine.ts'

const DAY = 24000

/** Of a block that is still being broken. */
const GOES_ON: ReadonlySet<Digging['stage']> = new Set<Digging['stage']>(['start', 'next', 'go on'])

const isDug = (block: string): boolean => !/^((.*_)?air|(flowing_)?(water|lava))(\[|$)/.test(block)

export class World {
  private readonly client: Client
  private stopped = false

  constructor (client: Client) { this.client = client }

  /** The name and the states of a block, such as "oak_log[pillar_axis=x]"; undefined where the server has not sent it yet. */
  blockAt (position: Vec3, layer: BlockLayer = BlockLayer.Normal): string | undefined {
    const id = this.runtimeIdAt(position, layer)
    return id === undefined ? undefined : blockName(this.client.state.world, id)
  }

  runtimeIdAt (position: Vec3, layer: BlockLayer = BlockLayer.Normal): number | undefined { return runtimeIdAt(this.client.state.world, position, layer) }

  /** Where blocks of a kind are, the nearest first: `findBlocks('chest')`, `findBlocks(/_log$/, { distance: 32, count: 5 })`. From the feet of the player, or `around`. */
  findBlocks (match: BlockMatch, { around = feetOf(this.client.state.player), distance = 16, count = Infinity }: { around?: Vec3, distance?: number, count?: number } = {}): Vec3[] {
    return findBlocks(this.client.state.world, match, around, distance).slice(0, count)
  }

  findBlock (match: BlockMatch, options: { around?: Vec3, distance?: number } = {}): Vec3 | undefined { return this.findBlocks(match, { ...options, count: 1 })[0] }

  /** Whether no other block hides all of a block: its middle and the middles of its faces are tried. */
  canSee (position: Vec3): boolean {
    const { state, state: { world } } = this.client, eyes = eyesOf(state), key = blockKey(position), id = this.runtimeIdAt(position)
    if (id === undefined) return false
    const middle = { x: 0.5, y: 0.5, z: 0.5 }, boxes = outlineOf(world, id).map(([x1, y1, z1, x2, y2, z2]) => ({ x: (x1! + x2!) / 2, y: (y1! + y2!) / 2, z: (z1! + z2!) / 2 }))
    return [middle, ...boxes, ...([0, 1, 2, 3, 4, 5] as const).map(middleOf)].some(point => {
      const way = subtract(add(position, point), eyes), far = Math.hypot(way.x, way.y, way.z)
      const hit = blockOnRay(world, eyes, { x: way.x / far, y: way.y / far, z: way.z / far }, undefined, far + 1e-3, Infinity)
      // nothing is hit on the way to air, or from inside the block
      return !hit || blockKey(hit.position) === key
    })
  }

  /** What a sign, a chest and so on has besides its states. */
  blockEntityAt (position: Vec3): NBT | undefined { return this.client.state.world.blockEntities.get(blockKey(position)) }

  /** The ticks of all days until now, as the client counts them on between two packets; undefined until the server has said it. */
  get time (): number | undefined { return timeOf(this.client.state.environment, this.client.state.player.tick) }

  /** From 0 in the morning to 24000: noon is 6000. */
  get timeOfDay (): number | undefined { return this.time === undefined ? undefined : this.time % DAY }

  get isRaining (): boolean { return this.client.state.environment.rain > 0 }

  get isThundering (): boolean { return this.client.state.environment.thunder > 0 }

  get difficulty (): Difficulty { return this.client.state.environment.difficulty }

  /** Where the player comes back: undefined with no point of its own. */
  get spawnPoint (): SpawnPoint | undefined { return this.client.state.environment.spawn }

  /** The ticks that a block takes with what is in the hand, as the player is now: 0 is at once, and Infinity never. */
  digTime (position: Vec3): number {
    const id = this.runtimeIdAt(position)
    if (id === undefined || !isDug(this.blockAt(position)!)) return Infinity
    return breaksAtOnce(this.client, id) ? 0 : Math.ceil(WHOLE / speedAt(this.client, position))
  }

  /** Whether the player can break a block from where it is. */
  canDig (position: Vec3): boolean {
    const { x, y, z } = subtract(add(position, { x: 0.5, y: 0.5, z: 0.5 }), eyesOf(this.client.state))
    return Math.hypot(x, y, z) <= REACH && this.digTime(position) < Infinity
  }

  /** Lets go of the block that `dig` breaks: that promise is rejected. */
  stopDigging (): void { this.stopped = true }

  /** Breaks a block with what is in the hand, and waits until it is gone. */
  dig (position: Vec3, { face = BlockFace.Up, ...limit }: Wait & { face?: BlockFace } = {}): Promise<void> { return this.client.turns.take(wait => this.breaks(position, face, wait), limit) }

  private async breaks (position: Vec3, face: BlockFace, wait: Wait): Promise<void> {
    const { client } = this, { player, world: { breaking }, globals: { version: { protocol } } } = client.state, key = blockKey(position)
    if (player.digging && GOES_ON.has(player.digging.stage)) throw new ActionError('not_possible', `The player digs already, at ${blockKey(player.digging.position)}`)
    // the input has yet to say that the last block is let go
    if (player.digging) await client.until(() => !player.digging, 'the last block to be let go', wait)
    const block = this.blockAt(position)
    if (!block || !isDug(block)) throw new ActionError('not_possible', `There is no block at ${key}`)
    client.interaction.lookAt(add(position, middleOf(face)))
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

  /** Places the block in the hand against a face of another one, and gives where it is. */
  place (against: Vec3, face: BlockFace = BlockFace.Up, wait?: Wait): Promise<Vec3> { return this.client.turns.take(turn => this.builds(against, face, turn), wait) }

  private async builds (against: Vec3, face: BlockFace, wait: Wait): Promise<Vec3> {
    // grass and water give way to the block
    const places = [add(against, directionOf(face)), against], before = places.map(place => this.runtimeIdAt(place))
    this.client.interaction.clickBlock(against, face, { source: SwingSource.Build })
    return await this.client.until(() => places.find((place, i) => this.runtimeIdAt(place) !== before[i]), `a block at ${blockKey(places[0]!)}`, wait)
  }
}
