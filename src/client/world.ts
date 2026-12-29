// The blocks around the player, the time and the weather.
import type { Client } from './client.ts'
import { BlockLayer } from '../protocol/enums.ts'
import type { NBT, Vec3 } from '../protocol/packets.ts'
import { timeOf, type Difficulty, type SpawnPoint } from '../state/environment.ts'
import { findBlocks, type BlockMatch } from '../state/find.ts'
import { Structure, type Drawn } from '../build/structure.ts'
import { feetOf } from '../state/player.ts'
import { blockKey, blockKind, runtimeIdAt, type Block } from '../state/world.ts'
import { blockOnRay, eyesOf, outlineOf } from './crosshair.ts'
import { add, middleOf, subtract } from './look.ts'

const DAY = 24000

export class World {
  private readonly client: Client

  constructor (client: Client) { this.client = client }

  /** A block: `{ name: 'oak_log', states: { pillar_axis: 'x' }, position }`; undefined where the server has not sent it yet. */
  blockAt ({ x, y, z }: Vec3, layer: BlockLayer = BlockLayer.Normal): Block | undefined {
    const position = { x, y, z }, id = this.runtimeIdAt(position, layer)
    return id === undefined ? undefined : { ...blockKind(this.client.state.world, id), position }
  }

  runtimeIdAt (position: Vec3, layer: BlockLayer = BlockLayer.Normal): number | undefined { return runtimeIdAt(this.client.state.world, position, layer) }

  /** The blocks of a kind, the nearest first: `findBlocks('chest')`, `findBlocks(/_log$/, { distance: 32, count: 5 })`. From the feet of the player, or `around`. */
  findBlocks (match: BlockMatch, { around = feetOf(this.client.state.player), distance = 16, count = Infinity }: { around?: Vec3, distance?: number, count?: number } = {}): Block[] {
    return findBlocks(this.client.state.world, match, around, distance).slice(0, count).map(at => this.blockAt(at)!)
  }

  findBlock (match: BlockMatch, options: { around?: Vec3, distance?: number } = {}): Block | undefined { return this.findBlocks(match, { ...options, count: 1 })[0] }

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

  /** What stands between two corners, to build it again elsewhere or to keep it as a file. */
  copy (from: Vec3, to: Vec3): Structure { return Structure.of(this.client.state.world, from, to) }

  /**
   * A building of your own: `blockAt` says for each cell, from 0 0 0 on, which block belongs there, with those of its states that are not as usual;
   * undefined leaves it as it is, and 'air' clears it. `design({ x: 5, y: 3, z: 5 }, ({ y }) => y ? 'oak_planks' : 'stone')`
   */
  design (size: Vec3, blockAt: (cell: Vec3) => Drawn | undefined): Structure { return Structure.design(this.client.state.world, size, blockAt) }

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
}
