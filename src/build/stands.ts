// From where the player can do something: places to stand on, or to build a pillar to.
import type { Vec3 } from '../protocol/packets.ts'
import { EYE_HEIGHT } from '../state/player.ts'
import { blockKey, isSolid, runtimeIdAt, type WorldState } from '../state/world.ts'
import { outlineOf } from '../client/crosshair.ts'
import { add, directionOf, subtract } from '../client/look.ts'
import type { Aim } from './clicks.ts'
import type { Survey } from './survey.ts'

const FAR = 4
/** So many places are looked at more closely. */
const SOME = 16

export interface Stand { cell: Vec3, eyes: Vec3, /** Something is under it now. */ hasFloor: boolean, /** The building has yet to come there. */ isOpen: boolean }

export class Stands {
  private readonly world: WorldState
  private readonly survey: Survey

  constructor (world: WorldState, survey: Survey) {
    this.world = world
    this.survey = survey
  }

  /** How high the floor is in a cell, from 0 to 1; undefined where something is in the way, and null in the air. */
  private floorIn (cell: Vec3): number | null | undefined {
    const top = (at: Vec3) => { const id = runtimeIdAt(this.world, at); return id === undefined ? undefined : !isSolid(this.world, id) ? 0 : Math.max(0, ...outlineOf(this.world, id).map(box => box[4]!)) }
    const here = top(cell), over = top({ ...cell, y: cell.y + 1 })
    if (here === undefined || here > 0.6 || over !== 0) return undefined
    if (here) return top({ ...cell, y: cell.y + 2 }) ? undefined : here
    return top({ ...cell, y: cell.y - 1 }) === 1 ? 0 : null
  }

  private at (cell: Vec3): Stand | undefined {
    const floor = this.floorIn(cell), { survey } = this
    if (floor === undefined) return undefined
    return { cell, eyes: { x: cell.x + 0.5, y: cell.y + (floor ?? 0) + EYE_HEIGHT, z: cell.z + 0.5 }, hasFloor: floor !== null, isOpen: survey.isOpen(cell) || survey.isOpen({ ...cell, y: cell.y + 1 }) }
  }

  isOnScaffold (cell: Vec3): boolean { return this.survey.scaffold.has(blockKey(add(cell, directionOf(0)))) }

  /** The first of some columns that have a floor near the height of the cell, and none of scaffold. */
  standIn (columns: readonly Vec3[]): Vec3 | undefined {
    for (const { x, y, z } of columns) for (let up = FAR; up >= -FAR; up--) {
      const stand = this.at({ x, y: y + up, z })
      if (stand?.hasFloor && !this.isOnScaffold(stand.cell)) return stand.cell
    }
    return undefined
  }

  /** The best of the places from which `sees` finds a click for a cell: where `counts` is the highest. Those that take no pillar come first. */
  around (at: Vec3, from: Vec3, isBad: (key: string, cell: Vec3) => boolean, sees: (eyes: Vec3, cell: Vec3) => Aim | undefined, counts: (eyes: Vec3) => number): Vec3[] {
    const found: Stand[] = []
    for (let x = -FAR; x <= FAR; x++) for (let z = -FAR; z <= FAR; z++) for (let y = -FAR; y <= FAR; y++) {
      const cell = { x: at.x + x, y: at.y + y, z: at.z + z }
      // its body would be in the way
      if (!x && !z && (y === 0 || y === -1)) continue
      if (isBad(blockKey(cell), cell)) continue
      const stand = this.at(cell)
      if (stand) found.push(stand)
    }
    const rank = ({ hasFloor, isOpen }: Stand) => (hasFloor ? 0 : 2) + Number(isOpen), far = ({ cell }: Stand) => { const way = subtract(cell, from); return Math.hypot(way.x, way.y * 2, way.z) }
    const known = found.map(stand => ({ stand, rank: rank(stand), far: far(stand) })).sort((a, b) => a.rank - b.rank || a.far - b.far)
    let best: Array<{ cell: Vec3, count: number }> = [], first: number | undefined
    for (const { stand, rank } of known) {
      if (best.length >= SOME || (first !== undefined && rank > first)) break
      if (!sees(stand.eyes, stand.cell)) continue
      first = rank
      best.push({ cell: stand.cell, count: counts(stand.eyes) })
    }
    const most = Math.max(...best.map(({ count }) => count))
    best = best.filter(({ count }) => count * 2 >= most)
    return best.map(({ cell }) => cell)
  }
}
