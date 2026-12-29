// Where to click so that a cell gets its block, as the player sees it from a place.
import { blockOnRay, isBuiltOver, outlineOf } from '../client/crosshair.ts'
import { FALLS } from '../client/hands.ts'
import { add, directionOf, rotationTo, subtract } from '../client/look.ts'
import type { BlockFace } from '../protocol/enums.ts'
import type { Vec3 } from '../protocol/packets.ts'
import { TAKES_CLICKS } from '../state/use-item.ts'
import { blockKey, isSolid, runtimeIdAt, type BlockKind, type WorldState } from '../state/world.ts'
import { isSide, opposite, SIDES, turned, type Side } from './directions.ts'
import { gives, leaves, mayGive, otherHalf, type Click } from './rules.ts'
import type { Survey, Task } from './survey.ts'

/** So far from the eyes: the server takes no click from much further. */
const REACH = 5
/** So much further to one side than to the other the player has to look for it to be certain. */
const CLEAR = 1.2
/** Where on a face it is tried: in the middle, then to its edges. */
const SPOTS = [0.5, 0.2, 0.8]
const FACES: readonly BlockFace[] = [1, 2, 3, 4, 5, 0]

export interface Aim { on: Vec3, face: BlockFace, point: Vec3 }

export class Clicks {
  private readonly world: WorldState
  private readonly survey: Survey
  /** By which faces a block may come into its cell. */
  private readonly faces = new Map<BlockKind, readonly BlockFace[]>()

  constructor (world: WorldState, survey: Survey) {
    this.world = world
    this.survey = survey
  }

  facesFor (block: BlockKind): readonly BlockFace[] {
    const known = this.faces.get(block) ?? FACES.filter(face => mayGive(block, face))
    this.faces.set(block, known)
    return known
  }

  /** Whether there is a block to click on, and the time has come: under this cell is nothing to be done, and a door gets its hinge. */
  isReady (task: Task): boolean {
    const { survey } = this, { at, block } = task, below = add(at, directionOf(0))
    if (survey.stateOf(task) === 'add') return true
    if (FALLS.test(block.name) && survey.isFree(below)) return false
    // what is under it may need a click from here, but for what only hangs
    const under = survey.byKey.get(blockKey(below))
    if (under && survey.isOpen(below) && this.facesFor(under.block).some(face => face !== 0)) return false
    const other = otherHalf(block)
    if (other && !survey.isFree(add(at, directionOf(other.towards)))) return false
    return this.facesFor(block).some(face => this.isThere(subtract(at, directionOf(face)))) && this.hasHinge(task)
  }

  /** Something that a block can be put against. */
  isThere (at: Vec3): boolean {
    const id = runtimeIdAt(this.world, at)
    return id !== undefined && !isBuiltOver(this.world, id) && outlineOf(this.world, id).length > 0
  }

  /** The hinge of a door is on the other side when there is another door to the left, or more wall to the right: seen from who goes in. */
  private hasHinge (task: Task): boolean {
    const { survey, world } = this, upper = /(^|_)door$/.test(task.block.name) ? survey.otherOf(task)?.block : undefined
    if (!upper) return true
    const [way, facing] = Object.entries(task.block.states).find(([key]) => key.endsWith('direction'))!, look = SIDES.find(side => gives({ name: task.block.name, states: { [way]: facing } }, { face: 1, look: side, towards: undefined, high: false, yaw: 0 }))!
    const beside = (quarters: number) => add(task.at, directionOf(turned(look, quarters))), isDoor = (at: Vec3) => /(^|_)door$/.test(survey.kindAt(at)?.name ?? '')
    const walls = (at: Vec3) => [at, add(at, directionOf(1))].filter(cell => { const id = runtimeIdAt(world, cell); return id !== undefined && isWall(world, id) }).length
    const left = beside(-1), right = beside(1)
    return Number(upper.states['door_hinge_bit']) === Number((isDoor(left) && !isDoor(right)) || walls(right) > walls(left))
  }

  /** The points to look at on a face of a block, in the world. */
  private * points (on: Vec3, face: BlockFace): Generator<Vec3> {
    const id = runtimeIdAt(this.world, on)
    if (id === undefined) return
    for (const box of outlineOf(this.world, id)) {
      const along = (axis: 0 | 1 | 2, part: number) => box[axis]! + (box[axis + 3]! - box[axis]!) * part
      const flat = face < 2 ? 1 : face < 4 ? 2 : 0, end = face % 2
      for (const u of SPOTS) for (const v of SPOTS) {
        const [x, y, z] = flat === 1 ? [along(0, u), along(1, end), along(2, v)] : flat === 2 ? [along(0, u), along(1, v), along(2, end)] : [along(0, end), along(1, v), along(2, u)]
        yield add(on, { x, y, z })
      }
    }
  }

  /** Whether the eyes see that point of a face, and it is near enough. */
  private sees (eyes: Vec3, on: Vec3, face: BlockFace, point: Vec3): boolean {
    const way = subtract(point, eyes), far = Math.hypot(way.x, way.y, way.z), out = directionOf(face)
    if (far > REACH || way.x * out.x + way.y * out.y + way.z * out.z >= 0) return false
    const hit = blockOnRay(this.world, eyes, { x: way.x / far, y: way.y / far, z: way.z / far }, undefined, far + 0.05, Infinity)
    return hit?.face === face && blockKey(hit.position) === blockKey(on)
  }

  /** A click that does what a cell needs, if there is one from here. */
  from (eyes: Vec3, task: Task): Aim | undefined {
    const { at, block } = task, state = this.survey.stateOf(task)
    if (Math.hypot(at.x + 0.5 - eyes.x, at.y + 0.5 - eyes.y, at.z + 0.5 - eyes.z) > REACH + 1.5) return undefined
    if (state === 'turn') return this.onto(eyes, at, undefined, (on, face, point) => leaves(block, clickOf(eyes, at, on, face, point)))
    if (state === 'dig' || state === 'left') return this.onto(eyes, at)
    if (state === 'add') return this.onto(eyes, at, this.isUpper(at) ? 0 : 1)
    return this.beside(eyes, at, this.facesFor(block), (on, face, point) => gives(block, clickOf(eyes, at, on, face, point)))
  }

  /** A point on a block next to a cell: on one that does nothing itself, when there is such a one. */
  private beside (eyes: Vec3, at: Vec3, faces: readonly BlockFace[], isGood: (on: Vec3, face: BlockFace, point: Vec3) => boolean): Aim | undefined {
    let other: Aim | undefined
    for (const face of faces) {
      const on = subtract(at, directionOf(face))
      if (!this.isThere(on) || (other && this.opens(on))) continue
      for (const point of this.points(on, face)) {
        if (!isGood(on, face, point) || !this.sees(eyes, on, face, point)) continue
        if (!this.opens(on)) return { on, face, point }
        other = { on, face, point }
        break
      }
    }
    return other
  }

  /** A block that is any block to stand on or to build on. */
  against (eyes: Vec3, at: Vec3): Aim | undefined {
    return this.beside(eyes, at, FACES, () => true)
  }

  /** Any point of a block that the player sees, or one on that face. */
  onto (eyes: Vec3, on: Vec3, only?: BlockFace, isGood: (on: Vec3, face: BlockFace, point: Vec3) => boolean = () => true): Aim | undefined {
    for (const face of only === undefined ? FACES : [only]) for (const point of this.points(on, face)) if (isGood(on, face, point) && this.sees(eyes, on, face, point)) return { on, face, point }
    return undefined
  }

  private isUpper (at: Vec3): boolean { return outlineOf(this.world, runtimeIdAt(this.world, at)!).every(([, low]) => low! > 0) }

  /** Whether a click on it does something else, so that the player has to sneak. */
  opens (on: Vec3): boolean { return TAKES_CLICKS.test(this.survey.kindAt(on)?.name ?? '') }
}

/** Seen from the eyes: what the server makes a block of. */
function clickOf (eyes: Vec3, at: Vec3, on: Vec3, face: BlockFace, point: Vec3): Click {
  const { x, z } = subtract(point, eyes), [across, along] = [Math.abs(x), Math.abs(z)]
  const look: Side | undefined = Math.max(across, along) < CLEAR * Math.min(across, along) ? undefined : across > along ? (x > 0 ? 5 : 4) : (z > 0 ? 3 : 2)
  return { face, look, towards: towardsFrom(eyes, at, look), high: isSide(face) && point.y - on.y > 0.5, yaw: rotationTo(eyes, point).yaw }
}

/** Up and down only for who is near, and higher than two blocks over the bottom of the cell or lower than that. */
function towardsFrom (eyes: Vec3, at: Vec3, look: Side | undefined): BlockFace | undefined {
  const up = eyes.y - at.y, off = Math.max(Math.abs(eyes.x - at.x - 0.5), Math.abs(eyes.z - at.z - 0.5)), across = look && opposite(look)
  if (Math.abs(up - 2) <= 0.1 || Math.abs(up) <= 0.1) return undefined
  if (up > 0 && up < 2) return across
  return off < 1.05 ? (up > 0 ? 1 : 0) : off >= 1.9 ? across : undefined
}

/** A whole block that no light gets through. */
export function isWall (world: WorldState, id: number): boolean {
  const boxes = outlineOf(world, id), { name } = world.registry.blockStatesByStateId[id]!
  return isSolid(world, id) && boxes.length === 1 && boxes[0]!.every((side, i) => side === (i < 3 ? 0 : 1)) && !/glass|leaves|ice$/.test(name)
}
