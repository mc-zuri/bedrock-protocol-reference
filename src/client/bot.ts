// The client as mineflayer-pathfinder knows a bot. It keeps nothing: what it reads comes from the client, and the keys go there.
import { EventEmitter } from 'node:events'
import pathfinding, { type Cell, type Goal, type PathBlock, type PathEvents, type Pathfinder } from 'mineflayer-pathfinder'
import { Vec3 as Vector3 } from 'vec3'
import type { Client } from './client.ts'
import { eyesOf } from './crosshair.ts'
import { Digger } from './digging.ts'
import { Gear } from './gear.ts'
import { subtract } from './look.ts'
import { breaksAtOnce } from './systems/mine.ts'
import type { Wait } from './waiter.ts'
import { ActionError } from '../errors.ts'
import type { EngineBlock } from '../physics/prismarine-block.d.ts'
import type { EngineBody } from '../physics/prismarine-physics.d.ts'
import type { Foresight } from '../physics/types.ts'
import { createWorldAdapter } from '../physics/world-adapter.ts'
import { BlockFace } from '../protocol/enums.ts'
import type { Vec3 } from '../protocol/packets.ts'
import { digSpeed } from '../state/dig.ts'
import type { ControlKey } from '../state/input.ts'
import { inHand } from '../state/using.ts'
import { blockKey } from '../state/world.ts'

const WATER = /water|^bubble_column$/
/** What hurts, holds or takes away who is in it or on it. */
const HARMS = /lava|^(soul_)?(fire|campfire)$|^(magma|cactus|web|sweet_berry_bush|wither_rose|powder_snow|pointed_dripstone|portal|end_portal|end_gateway)$/
/** These fall when what is under them goes. */
const FALLS = /^((red_|suspicious_)?sand|(suspicious_)?gravel|.*concrete_?powder|(.*_)?anvil|dragon_egg)$/
/** What holds something, or is somebody's: the way does not go through it. */
const KEPT = /chest|barrel|shulker_box|furnace|smoker|hopper|dispenser|dropper|crafter|brewing_stand|jukebox|lectern|decorated_pot|bed$|_sign$|spawner|beacon|conduit|lodestone|respawn_anchor|^frame$|glow_frame/
/** A block that is there again after so many times stays. */
const DIGS = 3
const TICK = 50
const RADIANS = Math.PI / 180

/** What a prediction does not take from the body as it is: it has its own, or gets a copy. */
const OWN = new Set(['bedrockYaw', 'bedrockPitch'])

/** On foot and through water. */
export class OnFoot extends pathfinding.Movements {
  /** Whether it may dig, where it stands on something. */
  dig = false
  private readonly walker: Bot

  constructor (bot: Bot) {
    super(bot)
    this.walker = bot
    Object.assign(this, { canDig: false, allow1by1towers: false, allowParkour: false, scafoldingBlocks: [], climbables: new Set() })
  }

  override getBlock (at: Cell, dx: number, dy: number, dz: number): PathBlock {
    const block = super.getBlock(at, dx, dy, dz)
    // where the client has not got the world
    if (!block.position) return block
    const { name } = block
    if (WATER.test(name)) block.liquid = true
    if (/lava/.test(name)) block.liquid = true
    block.canFall = FALLS.test(name)
    if (HARMS.test(name)) block.safe = block.physical = false
    // it has a shape in some versions only
    if (name === 'ladder') block.physical = false
    return block
  }

  override startSearch (goal: Goal): void {
    super.startSearch(goal)
    this.walker.forgetTimes()
  }

  override getNeighbors (from: Cell): Cell[] {
    this.canDig = this.dig && !this.getBlock(from, 0, 0, 0).liquid
    return super.getNeighbors(from)
  }

  override safeToBreak (block: PathBlock): boolean {
    return !!block.position && !HARMS.test(block.name) && !KEPT.test(block.name) && super.safeToBreak(block)
  }

  /** Not across a corner where the floor hurts. */
  override getMoveDiagonal (from: Cell, to: { x: number, z: number }, moves: Cell[]): void {
    if ([this.getBlock(from, to.x, -1, 0), this.getBlock(from, 0, -1, to.z)].some(({ name }) => HARMS.test(name))) return
    super.getMoveDiagonal(from, to, moves)
  }
}

export class Bot extends EventEmitter<PathEvents> {
  /** The plugin sets it. */
  pathfinder!: Pathfinder
  readonly registry: Client['state']['globals']['registry']
  readonly entity: object
  /** What the player wears is in the body already. */
  readonly inventory = { items: () => [], slots: Array<null>(46).fill(null) }
  readonly game: { minY: number }
  readonly physics: { simulatePlayer: (copy: EngineBody) => EngineBody }
  /** What it does with its hands now, until that has ended. */
  work: Promise<void> | undefined
  private stops = new AbortController()
  private wait: Wait = {}
  /** How often each block was dug on this way. */
  private readonly dug = new Map<string, number>()
  /** By runtime id, in ms. */
  private readonly times = new Map<number, number>()
  private readonly digger: Digger
  private readonly gear: Gear
  private digs: Vec3 | undefined
  private readonly client: Client
  private readonly world: Pick<ReturnType<typeof createWorldAdapter>, 'getBlock'>
  private readonly foresight: Foresight

  constructor (client: Client, foresight: Foresight) {
    super()
    const { state, state: { globals: { registry }, input: { camera } } } = client, { body } = foresight, begun = new WeakSet<EngineBody>()
    this.client = client
    this.digger = new Digger(client)
    this.gear = new Gear(client)
    this.foresight = foresight
    // the plugin looks for what it would build with: here it builds nothing
    this.registry = Object.create(registry, { itemsByName: { value: { dirt: { id: 0 }, cobblestone: { id: 0 } } } }) as typeof registry
    this.world = createWorldAdapter(state.world)
    this.game = { minY: registry.version['>=']('1.18.0') ? -64 : 0 }
    this.entity = {
      // the body has them
      effects: {},
      get position () { return body.pos.clone() },
      get velocity () { return body.vel.clone() },
      get onGround () { return body.onGround === true },
      get isInWater () { return body.isInWater === true },
      // 0 is to the north, and it grows to the left
      get yaw () { return Math.PI - camera.yaw * RADIANS },
      get pitch () { return -camera.pitch * RADIANS }
    }
    this.physics = {
      simulatePlayer (copy) {
        if (!begun.has(copy)) {
          begun.add(copy)
          // the numbers and switches of the body, as its effects, its boots and its food
          for (const [key, value] of Object.entries(body)) if (!OWN.has(key) && (typeof value !== 'object' || key === 'attributes')) Object.assign(copy, { [key]: value })
        }
        return foresight.simulate(copy)
      }
    }
  }

  /** By runtime id: where the way does not go. */
  get entities (): Record<string, object> {
    return Object.fromEntries(this.client.entities.near().map(({ id, entity: { type, position, metadata } }) =>
      [String(id), { name: type, position, width: Number(metadata.get('boundingbox_width') ?? 0), height: Number(metadata.get('boundingbox_height') ?? 0) }]))
  }

  get bedrockPhysicsState (): EngineBody['bedrock'] { return this.foresight.copyOfState() }
  get controlState (): Record<ControlKey, boolean> { return { ...this.client.state.input.held } }
  setControlState (key: ControlKey, pressed: boolean): void { this.client.input.setKey(key, pressed) }
  clearControlStates (): void { this.client.input.clearKeys() }
  look (yaw: number, pitch: number): void {
    const degrees = 180 - yaw / RADIANS
    this.client.input.look(-pitch / RADIANS, degrees - 360 * Math.floor((degrees + 180) / 360))
  }

  /** A new way: `wait` ends the work on it. */
  begin (wait: Wait): void {
    this.wait = wait
    this.dug.clear()
  }

  /** The player may have got another tool. */
  forgetTimes (): void { this.times.clear() }

  /** How long a block takes with the best tool that the player has. */
  private digTime (position: Vec3, id: number): number {
    const known = this.times.get(id)
    if (known !== undefined) return known
    const { client, client: { state } } = this
    // what only the server knows has no shape: nobody digs it here
    const speed = breaksAtOnce(client, id) ? Infinity : digSpeed({ ...state, player: { ...state.player, onGround: true } }, id, this.digger.bestTool(position)?.item ?? inHand(state))!
    const time = Math.ceil(1 / speed) * TICK
    this.times.set(id, time)
    return time
  }

  dig ({ position }: EngineBlock): Promise<void> {
    const { x, y, z } = position as Vec3, work = this.breaks({ x, y, z })
    this.work = work.catch(() => {}).finally(() => {
      this.work = this.digs = undefined
      this.emit('diggingCompleted')
    })
    return work
  }

  private async breaks (at: Vec3): Promise<void> {
    const key = blockKey(at), times = (this.dug.get(key) ?? 0) + 1, { signal } = this.wait
    if (times > DIGS) throw new ActionError('not_possible', `The block at ${key} comes back`)
    this.dug.set(key, times)
    this.digs = at
    this.stops = new AbortController()
    const wait = { ...this.wait, signal: AbortSignal.any([this.stops.signal, ...signal ? [signal] : []]) }, best = this.digger.bestTool(at)
    if (best) await this.gear.wear(item => item === best.item, 'mainhand', wait)
    await this.digger.dig(at, this.faceOf(at), wait)
  }

  /** The side of a block that the player sees. */
  private faceOf ({ x, y, z }: Vec3): BlockFace {
    const eyes = eyesOf(this.client.state), to = subtract(eyes, { x: x + 0.5, y: y + 0.5, z: z + 0.5 })
    if (Math.abs(to.y) >= Math.max(Math.abs(to.x), Math.abs(to.z))) return to.y > 0 ? BlockFace.Up : BlockFace.Down
    if (Math.abs(to.x) >= Math.abs(to.z)) return to.x > 0 ? BlockFace.East : BlockFace.West
    return to.z > 0 ? BlockFace.South : BlockFace.North
  }

  /** The plugin plans again after each change near the way, also when the block that it digs is gone. */
  stopDigging (): void {
    const at = this.digs, block = at && this.blockAt(at)
    if (!block || block.shapes?.length) this.stops.abort()
  }

  /** Null where the client has not got the world: the way does not go there. */
  blockAt (at: Cell): EngineBlock | null {
    const block = this.world.getBlock(new Vector3(at.x, at.y, at.z))
    return block && Object.assign(block, { isWaterlogged: WATER.test(block.liquid?.name ?? ''), digTime: () => this.digTime(at, block.stateId!) })
  }
}
