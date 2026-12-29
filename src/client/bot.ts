// The client as mineflayer-pathfinder knows a bot. It keeps nothing: what it reads comes from the client, and the keys go there.
import { EventEmitter } from 'node:events'
import type { Cell, PathEvents, Pathfinder } from 'mineflayer-pathfinder'
import { Vec3 as Vector3 } from 'vec3'
import type { Client } from './client.ts'
import { foreseeGlide, isEarly, pullUp, ROCKET } from './glide.ts'
import type { Hands } from './hands.ts'
import { add } from './look.ts'
import { WATER } from './on-foot.ts'
import type { EngineBlock } from '../physics/prismarine-block.d.ts'
import type { EngineBody } from '../physics/prismarine-physics.d.ts'
import type { Foresight } from '../physics/types.ts'
import { BOAT_FLOOR } from '../physics/entities.ts'
import { createWorldAdapter } from '../physics/world-adapter.ts'
import type { Vec3 } from '../protocol/packets.ts'
import type { ControlKey } from '../state/input.ts'
import { inHand } from '../state/using.ts'

const RADIANS = Math.PI / 180

interface Named { name: string }

/** What a prediction does not take from the body as it is: it has its own, or gets a copy. */
const OWN = new Set(['bedrockYaw', 'bedrockPitch', 'elytraFlying', 'fireworkUsed', 'fireworkRocketDuration'])
/** So many ticks a rocket pushes where the server does not say it. */
const PUSH = 20
/** So many ticks after a rocket the server has not answered yet. */
const ANSWER = 10

export class Bot extends EventEmitter<PathEvents> {
  /** The plugin sets it. */
  pathfinder!: Pathfinder
  readonly registry: Client['state']['globals']['registry']
  readonly entity: { readonly position: Cell, readonly [key: string]: unknown }
  readonly inventory = { slots: Array<Named | null>(46).fill(null), items: (): Named[] => this.client.inventory.items().map(({ item }) => item) }
  readonly game: { minY: number }
  readonly physics: { simulatePlayer: (copy: EngineBody) => EngineBody }
  private readonly client: Client
  private readonly world: Pick<ReturnType<typeof createWorldAdapter>, 'getBlock'>
  private readonly foresight: Foresight
  private readonly hands: Hands
  /** Whether it may glide. */
  glides = false
  private isLate = false
  /** When it last used a rocket. */
  private fired: bigint | undefined
  /** The block that it digs. */
  private digs: Vec3 | undefined

  constructor (client: Client, foresight: Foresight, hands: Hands) {
    super()
    const { state, state: { globals: { registry }, input: { camera } } } = client, { body } = foresight, begun = new WeakSet<EngineBody>()
    this.client = client
    this.hands = hands
    this.foresight = foresight
    // the plugin looks for what it would build with: here it builds nothing
    this.registry = Object.create(registry, { itemsByName: { value: { dirt: { id: 0 }, cobblestone: { id: 0 } } } }) as typeof registry
    this.world = createWorldAdapter(state.world)
    this.game = { minY: registry.version['>=']('1.18.0') ? -64 : 0 }
    this.entity = {
      // the body has them
      effects: {},
      // in a boat that is where it floats
      get position () { return body.vehicle ? body.vehicle.pos.offset(0, -BOAT_FLOOR, 0) : body.pos.clone() },
      get velocity () { return body.vel.clone() },
      get onGround () { return body.onGround === true },
      get flying () { return body.bedrock?.flying === true },
      get elytraFlying () { return body.elytraFlying === true },
      get isInWater () { return body.isInWater === true },
      // 0 is to the north, and it grows to the left
      get yaw () { return Math.PI - camera.yaw * RADIANS },
      get pitch () { return -camera.pitch * RADIANS }
    }
    this.physics = {
      simulatePlayer: copy => {
        if (!begun.has(copy)) {
          begun.add(copy)
          // the numbers and switches of the body, as its effects, its boots and its food
          for (const [key, value] of Object.entries(body)) if (!OWN.has(key) && (typeof value !== 'object' || key === 'attributes')) Object.assign(copy, { [key]: value })
        }
        return this.glides ? foreseeGlide(copy, foresight.simulate) : foresight.simulate(copy)
      }
    }
  }

  /** By runtime id: where the way does not go. */
  get entities (): Record<string, object> {
    return Object.fromEntries(this.client.entities.near().map(({ id, entity: { type, position, metadata } }) =>
      [String(id), { id, name: type, position, width: Number(metadata.get('boundingbox_width') ?? 0), height: Number(metadata.get('boundingbox_height') ?? 0) }]))
  }

  get bedrockPhysicsState (): EngineBody['bedrock'] { return this.foresight.copyOfState() }
  get bedrockVehicle (): EngineBody['vehicle'] { return this.foresight.copyOfVehicle() }
  /** How far it has fallen, in blocks. */
  get fallen (): number { return this.foresight.body.bedrock!.fallDistance }
  /** Not from the state, where the server says it. */
  get isGliding (): boolean { return this.foresight.body.elytraFlying === true }
  /** The plugin looks there for an elytra. */
  wears (): boolean { return (this.inventory.slots[6] = this.client.player.equipment.chest ?? null)?.name === 'elytra' }
  /** Not from the state, which has it before the body is in it. */
  get vehicle (): object | undefined { return this.foresight.body.vehicle }
  /** How long a rocket pushes on, in ticks. */
  get fireworkRocketDuration (): number {
    const { client: { state: { player: { tick } } }, fired, foresight: { body: { fireworkRocketDuration: ticks = 0 } } } = this
    return ticks < 0 || (!ticks && fired !== undefined && tick - fired < ANSWER) ? PUSH : ticks
  }

  get heldItem (): Named | undefined { return inHand(this.client.state) }
  get controlState (): Record<ControlKey, boolean> { return { ...this.client.state.input.held } }
  /** It has a key more, which says what a jump is for. */
  setControlState (key: ControlKey | 'fly', pressed: boolean): void { if (key !== 'fly') this.client.input.setKey(key, pressed && !(key === 'jump' && this.glides && isEarly(this.foresight.body))) }
  clearControlStates (): void { this.client.input.clearKeys() }
  look (yaw: number, pitch: number): void {
    const degrees = 180 - yaw / RADIANS, up = this.isGliding ? pullUp(pitch, this.foresight.body.vel.y) : pitch
    this.client.input.look(-up / RADIANS, degrees - 360 * Math.floor((degrees + 180) / 360))
  }

  lookAt (point: Vec3): void { this.client.input.lookAt(point) }

  // What the plugin asks the hands for

  dig ({ position }: EngineBlock): Promise<void> {
    const { x, y, z } = position as Vec3, at = this.digs = { x, y, z }
    return this.hands.dig(at).finally(() => {
      this.digs = undefined
      this.emit('diggingCompleted')
    })
  }

  /** The plugin plans again after each change near the way, also when the block that it digs is gone. */
  stopDigging (): void {
    const at = this.digs, block = at && this.blockAt(at)
    if (!block || block.shapes?.length) this.hands.stop()
  }

  /** The hands take it when they build. The plugin asks again in the ticks that a placement takes, and would begin another one: that one is nothing. */
  equip ({ name }: Partial<Named>): Promise<void> {
    this.isLate = this.hands.work !== undefined
    if (this.hands.work) return this.hands.work.then(() => {})
    return name === undefined ? Promise.resolve() : this.hands.take(name)
  }

  placeBlock ({ position }: EngineBlock, side: Vec3): Promise<void> {
    const { x, y, z } = position as Vec3
    if (this.isLate) return Promise.resolve()
    return this.hands.place({ x, y, z }, add({ x, y, z }, side))
  }

  /** Clicks on a door. Without an answer the plugin waits, and `goto` looks for another way: it would ask again in each tick. */
  activateBlock ({ position }: EngineBlock): Promise<void> {
    const { x, y, z } = position as Vec3
    return this.hands.open({ x, y, z }).then(() => { this.emit('doorTurned') }, () => new Promise(() => {}))
  }

  /** Puts the boat in the hand on the water. It is 1.4 wide, and from some version on the server takes none that is in a block: it goes away from the bank. */
  placeEntity ({ position }: EngineBlock): Promise<void> {
    const { x, y, z } = position as Vec3, sides = [-1, 0, 1]
    const isSolid = (dx: number, dz: number) => [0, 1].some(up => this.blockAt({ x: x + dx, y: y + up, z: z + dz })?.boundingBox === 'block')
    const [west, east, north, south] = [sides.some(i => isSolid(-1, i)), sides.some(i => isSolid(1, i)), sides.some(i => isSolid(i, -1)), sides.some(i => isSolid(i, 1))].map(Number) as [number, number, number, number]
    return this.hands.launch({ x, y, z }, { x: x + 0.5 + (west - east) * 0.3, y: y + 1, z: z + 0.5 + (north - south) * 0.3 })
  }

  /** Uses the rocket in the hand. */
  activateItem (): void {
    const { client, client: { state } } = this
    // the server has to know that it glides
    if (inHand(state)?.name !== ROCKET || !state.player.flags.gliding) return
    this.fired = state.player.tick
    client.internals.interaction.useItem()
  }

  mount ({ id }: { id: bigint }): void { this.client.internals.interaction.clickEntity(id) }
  dismount (): void { this.client.state.input.dismount = true }

  /** Null where the client has not got the world: the way does not go there. */
  blockAt (at: Cell): EngineBlock | null {
    const block = this.world.getBlock(new Vector3(at.x, at.y, at.z))
    return block && Object.assign(block, { isWaterlogged: WATER.test(block.liquid?.name ?? ''), digTime: () => this.hands.digTime(at, block.stateId!) })
  }
}
