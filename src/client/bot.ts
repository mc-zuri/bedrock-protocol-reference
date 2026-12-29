// The client as mineflayer-pathfinder knows a bot. It keeps nothing: what it reads comes from the client, and the keys go there.
import { EventEmitter } from 'node:events'
import pathfinding, { type Cell, type Move, type PathBlock, type PathEvents, type Pathfinder } from 'mineflayer-pathfinder'
import { Vec3 as Vector3 } from 'vec3'
import type { Client } from './client.ts'
import type { EngineBlock } from '../physics/prismarine-block.d.ts'
import type { EngineBody } from '../physics/prismarine-physics.d.ts'
import type { Foresight } from '../physics/types.ts'
import { createWorldAdapter } from '../physics/world-adapter.ts'
import type { ControlKey } from '../state/input.ts'

const WATER = /water|^bubble_column$/
/** What hurts, holds or takes away who is in it or on it. */
const HARMS = /lava|^(soul_)?(fire|campfire)$|^(magma|cactus|web|sweet_berry_bush|wither_rose|powder_snow|pointed_dripstone|portal|end_portal|end_gateway)$/
const RADIANS = Math.PI / 180

/** What a prediction does not take from the body as it is: it has its own, or gets a copy. */
const OWN = new Set(['bedrockYaw', 'bedrockPitch'])

/** Where a cell of the search is. When a tick ends before the search, the plugin moves those of its best way so far to the middle of the blocks, and goes on with them. */
export function cellOf (cell: Cell | Move): Cell {
  if (!('hash' in cell)) return cell
  const [x = 0, y = 0, z = 0] = cell.hash.split(',').map(Number)
  return { x, y, z }
}

/** On foot and through water. */
export class OnFoot extends pathfinding.Movements {
  constructor (bot: object) {
    super(bot)
    Object.assign(this, { canDig: false, allow1by1towers: false, allowParkour: false, scafoldingBlocks: [], climbables: new Set() })
  }

  override getBlock (at: Cell, dx: number, dy: number, dz: number): PathBlock {
    const block = super.getBlock(at, dx, dy, dz)
    // where the client has not got the world
    if (!block.position) return block
    const { name } = block
    if (WATER.test(name)) block.liquid = true
    if (HARMS.test(name)) block.safe = block.physical = false
    // it has a shape in some versions only
    if (name === 'ladder') block.physical = false
    return block
  }

  override getNeighbors (from: Move): Move[] { return super.getNeighbors(Object.assign(from, cellOf(from))) }

  /** Not across a corner where the floor hurts. */
  override getMoveDiagonal (from: Cell, to: { x: number, z: number }, moves: Move[]): void {
    if ([this.getBlock(from, to.x, -1, 0), this.getBlock(from, 0, -1, to.z)].some(({ name }) => HARMS.test(name))) return
    super.getMoveDiagonal(from, to, moves)
  }
}

export class Bot extends EventEmitter<PathEvents> {
  /** The plugin sets it. */
  pathfinder!: Pathfinder
  readonly registry: Client['state']['globals']['registry']
  readonly entity: object
  readonly entities = {}
  /** What the player wears is in the body already. */
  readonly inventory = { items: () => [], slots: Array<null>(46).fill(null) }
  readonly game: { minY: number }
  readonly physics: { simulatePlayer: (copy: EngineBody) => EngineBody }
  private readonly client: Client
  private readonly world: Pick<ReturnType<typeof createWorldAdapter>, 'getBlock'>
  private readonly foresight: Foresight

  constructor (client: Client, foresight: Foresight) {
    super()
    const { state, state: { globals: { registry }, input: { camera } } } = client, { body } = foresight, begun = new WeakSet<EngineBody>()
    this.client = client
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

  get bedrockPhysicsState (): EngineBody['bedrock'] { return this.foresight.copyOfState() }
  get controlState (): Record<ControlKey, boolean> { return { ...this.client.state.input.held } }
  setControlState (key: ControlKey, pressed: boolean): void { this.client.input.setKey(key, pressed) }
  clearControlStates (): void { this.client.input.clearKeys() }
  look (yaw: number, pitch: number): void {
    const degrees = 180 - yaw / RADIANS
    this.client.input.look(-pitch / RADIANS, degrees - 360 * Math.floor((degrees + 180) / 360))
  }

  /** Null where the client has not got the world: the way does not go there. */
  blockAt (at: Cell): EngineBlock | null {
    const block = this.world.getBlock(new Vector3(at.x, at.y, at.z))
    return block && Object.assign(block, { isWaterlogged: WATER.test(block.liquid?.name ?? '') })
  }
}
