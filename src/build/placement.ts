// Where a building goes: turned with the clock, or as in a mirror, and the states of its blocks with it.
import type { BlockFace } from '../protocol/enums.ts'
import type { Vec3 } from '../protocol/packets.ts'
import type { BlockKind } from '../state/world.ts'
import { faceOf, isSide, like, opposite, quarter, sideOfQuarter, sideOfStair, stair, turned, type Side, type Value } from './directions.ts'
import type { Part, Structure } from './structure.ts'

export interface Placement {
  /** Its lowest corner to the north west. */
  at: Vec3
  /** Quarters with the clock, seen from above. Default: 0. */
  turns?: 0 | 1 | 2 | 3
  /** East and west change places, before it is turned. Default: false. */
  mirror?: boolean
}

/** From the numbers of the rails to the sides that they go to; from 2 to 5 the first one is up a block. */
const RAILS: ReadonlyArray<readonly [Side, Side]> = [[2, 3], [5, 4], [5, 4], [4, 5], [2, 3], [3, 2], [3, 5], [3, 4], [2, 4], [2, 5]]
const LIES: Readonly<Record<string, string>> = { x: 'z', z: 'x', east_west: 'north_south', north_south: 'east_west' }

export class Site {
  private readonly turns: number
  private readonly mirror: boolean
  private readonly at: Vec3
  private readonly structure: Structure
  private readonly known = new Map<BlockKind, BlockKind>()

  constructor (structure: Structure, { at, turns = 0, mirror = false }: Placement) {
    this.structure = structure
    this.turns = turns
    this.mirror = mirror
    this.at = at
  }

  /** All cells that the building says something about, from the lowest layer up. */
  parts (): Array<Part & { at: Vec3 }> {
    const { structure, structure: { size }, turns, mirror } = this, found: Array<Part & { at: Vec3 }> = []
    for (let y = 0; y < size.y; y++) for (let x = 0; x < size.x; x++) for (let z = 0; z < size.z; z++) {
      const part = structure.at({ x, y, z })
      if (!part) continue
      const mx = mirror ? size.x - 1 - x : x
      const [tx, tz] = ([[mx, z], [size.z - 1 - z, mx], [size.x - 1 - mx, size.z - 1 - z], [z, size.x - 1 - mx]] as const)[turns as 0]
      found.push({ ...part, block: this.turned(part.block), at: { x: this.at.x + tx, y: this.at.y + y, z: this.at.z + tz } })
    }
    return found
  }

  private side = (side: Side): Side => turned(this.mirror && side > 3 ? opposite(side) as Side : side, this.turns)
  private face (face: BlockFace): BlockFace { return isSide(face) ? this.side(face) : face }

  private turned (block: BlockKind): BlockKind {
    if (!this.turns && !this.mirror) return block
    const known = this.known.get(block) ?? { name: block.name, states: Object.fromEntries(Object.entries(block.states).map(([key, value]) => [key, this.state(block.name, key.replace('minecraft:', ''), value)])) }
    this.known.set(block, known)
    return known
  }

  private state (name: string, key: string, value: Value): Value {
    const { turns, mirror } = this, isDoor = /(^|_)door$/.test(name), across = turns % 2 === 1
    switch (key) {
      case 'pillar_axis': return across ? LIES[value] ?? value : value
      case 'weirdo_direction': return stair(this.side(sideOfStair(value)))
      case 'direction':
        if (name.endsWith('trapdoor')) return stair(this.side(sideOfStair(value)))
        return quarter(isDoor ? this.doorway(sideOfQuarter(value)) : this.side(sideOfQuarter(value)))
      case 'cardinal_direction': case 'facing_direction': case 'block_face': case 'torch_facing_direction': {
        const face = faceOf(value)
        return face < 0 ? value : like(value, isDoor ? this.doorway(face as Side) : this.face(face))
      }
      case 'door_hinge_bit': return mirror ? 1 - Number(value) : value
      case 'ground_sign_direction': return ((mirror ? 16 - Number(value) : Number(value)) + turns * 4) % 16
      case 'lever_direction': {
        const [end, ...lies] = String(value).split('_'), way = lies.join('_')
        return way ? `${end}_${across ? LIES[way]! : way}` : like(value, this.face(faceOf(value)))
      }
      case 'rail_direction': {
        const [one, other] = RAILS[Number(value)]!.map(this.side) as [Side, Side], isUp = Number(value) > 1 && Number(value) < 6
        return RAILS.findIndex(([a, b], i) => (i > 1 && i < 6) === isUp && ((a === one && b === other) || (!isUp && a === other && b === one)))
      }
      default: return value
    }
  }

  /** The facing of a door is that of who goes in, turned with the clock: in a mirror it is on the other side of that. */
  private doorway (side: Side): Side { return this.mirror ? opposite(this.side(side)) as Side : this.side(side) }
}
