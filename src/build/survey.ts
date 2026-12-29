// What is still to be done for a building: each cell of it is compared with the world, also after a break.
import { isBuiltOver } from '../client/crosshair.ts'
import type { Item } from '../protocol/items.ts'
import { compoundIn, stringIn } from '../protocol/nbt.ts'
import type { Vec3 } from '../protocol/packets.ts'
import { blockKey, blockKind, runtimeIdAt, type BlockKind, type WorldState } from '../state/world.ts'
import { add, directionOf } from '../client/look.ts'
import { numberIn } from '../protocol/nbt.ts'
import { isDouble, itemName, matches, otherHalf, turnsTo, variantsOf, whyNot } from './rules.ts'
import type { Part } from './structure.ts'

/** One cell of the building. */
export interface Task extends Part { at: Vec3, key: string }

/**
 * `unknown`: the server has not sent it. `dig`: something else is there. `add`: the second slab. `turn`: some clicks make it right.
 * `half`: it comes with the other half. `left`: a block that the player has put there for its way.
 */
export type State = 'done' | 'unknown' | 'dig' | 'place' | 'add' | 'turn' | 'half' | 'left'

const isAir = ({ name }: BlockKind): boolean => name.endsWith('air')
const LIQUID = /water|lava/

export class Survey {
  readonly tasks: readonly Task[]
  /** By the key of their cell. */
  readonly byKey: ReadonlyMap<string, Task>
  /** What the player has put there for its way, or to build on: it goes away in the end. */
  readonly scaffold: Map<string, Vec3>
  /** Why a cell stays as it is. */
  readonly skipped = new Map<Task, string>()
  private readonly world: WorldState
  private readonly states = new Map<Task, State>()
  private line: { axis: 'x' | 'z', all: number[] } | undefined
  private readonly kinds = new Map<number, BlockKind>()
  private readonly known = new Map<BlockKind, Map<number, State>>()

  constructor (world: WorldState, parts: ReadonlyArray<Part & { at: Vec3 }>, scaffold = new Map<string, Vec3>()) {
    this.world = world
    this.scaffold = scaffold
    this.tasks = parts.map(part => ({ ...part, key: blockKey(part.at) }))
    this.byKey = new Map(this.tasks.map(task => [task.key, task]))
    const { registry } = world, reasons = new Map<BlockKind, string | undefined>()
    for (const task of this.tasks) {
      const { block } = task
      if (isAir(block)) continue
      const usual = registry.blocksByName[block.name]?.defaultState
      if (!reasons.has(block)) reasons.set(block, whyNot(block, usual === undefined ? undefined : this.kindOf(usual)))
      const other = this.otherOf(task), why = reasons.get(block) ?? (other === null ? 'its other half is not in the building' : undefined)
      if (why) this.skipped.set(task, why)
    }
  }

  kindOf (runtimeId: number): BlockKind {
    const known = this.kinds.get(runtimeId) ?? blockKind(this.world, runtimeId)
    this.kinds.set(runtimeId, known)
    return known
  }

  kindAt (at: Vec3): BlockKind | undefined {
    const id = runtimeIdAt(this.world, at)
    return id === undefined ? undefined : this.kindOf(id)
  }

  /** Air and what gives way to a block. */
  isFree (at: Vec3): boolean {
    const id = runtimeIdAt(this.world, at)
    return id !== undefined && isBuiltOver(this.world, id)
  }

  /** The other cell of a door or a bed; undefined when it is alone, and null when the building lacks it. */
  otherOf (task: Task): Task | null | undefined {
    const half = otherHalf(task.block), other = half && this.byKey.get(blockKey(add(task.at, directionOf(half.towards))))
    return half && (other?.block.name === task.block.name ? other : null)
  }

  /** Looks at all cells again, and gives those that are not done, from the lowest up. */
  look (): Task[] {
    this.states.clear()
    for (const task of this.tasks) this.states.set(task, this.judge(task))
    return this.tasks.filter(task => this.states.get(task) !== 'done')
  }

  stateOf (task: Task): State { return this.states.get(task)! }
  /** Whether a cell still waits for its block: nothing else may go there. */
  isOpen (at: Vec3): boolean {
    const task = this.byKey.get(blockKey(at))
    return task !== undefined && !isAir(task.block) && this.judge(task) !== 'done' && !this.skipped.has(task)
  }

  judge (task: Task): State {
    const { at, key, block } = task, id = runtimeIdAt(this.world, at)
    if (id === undefined) return 'unknown'
    const known = this.known.get(block) ?? new Map<number, State>()
    this.known.set(block, known)
    const state = known.get(id) ?? this.compare(block, id)
    known.set(id, state)
    if (state === 'dig' && isAir(block) && this.scaffold.has(key)) return 'left'
    return state === 'done' && !this.hasColor(task) ? 'dig' : state
  }

  private compare (wanted: BlockKind, id: number): State {
    const there = this.kindOf(id)
    // it lets water be: that comes again
    if (isAir(wanted)) return isAir(there) || LIQUID.test(there.name) ? 'done' : 'dig'
    if (matches(wanted, there)) return 'done'
    if (isDouble(wanted) && !isDouble(there) && matches({ ...wanted, name: there.name, states: Object.fromEntries(variantsOf(wanted)) }, there) && itemName(there.name) === itemName(wanted.name)) return 'add'
    if (turnsTo(wanted, there)) return 'turn'
    return !isBuiltOver(this.world, id) ? 'dig' : otherHalf(wanted)?.isSecond ? 'half' : 'place'
  }

  /** For players who build together: how much of the building is before a cell along its longer side, from 0 to 1. */
  shareAt (at: Vec3): number {
    this.line ??= (() => {
      const spans = (['x', 'z'] as const).map(axis => { const all = this.tasks.filter(({ block }) => !isAir(block)).map(task => task.at[axis]).sort((a, b) => a - b); return { axis, all, long: all.at(-1)! - all[0]! } })
      return spans[0]!.long >= spans[1]!.long ? spans[0]! : spans[1]!
    })()
    const { axis, all } = this.line, before = all.findIndex(value => value >= at[axis])
    return (before < 0 ? all.length - 1 : before) / all.length
  }

  /** Beds have it besides their states. */
  private hasColor ({ block, at, entity }: Task): boolean {
    const color = numberIn(entity?.['color']), there = numberIn(this.world.blockEntities.get(blockKey(at))?.value['color'])
    return block.name !== 'bed' || color === undefined || there === undefined || color === there
  }

  /** Whether an item places the block of a cell: it is of the same wood, stone or color. */
  isFor ({ block, entity }: Task): (item: Item) => boolean {
    const name = itemName(block.name), variants = variantsOf(block)
    return item => {
      const kind = item.blockId ? this.kindOf(item.blockId) : undefined
      if (itemName(item.name) !== name && (!kind || itemName(kind.name) !== name)) return false
      if (block.name === 'bed') return item.metadata === (numberIn(entity?.['color']) ?? 0)
      return variants.every(([key, value]) => typeof value === 'number' || !kind || !(key in kind.states) || kind.states[key] === value)
    }
  }
}

/** What is written on the front of a sign. */
export const textOf = ({ entity }: Part): string => stringIn(compoundIn(entity?.['FrontText'])?.['Text']) ?? stringIn(entity?.['Text']) ?? ''

/** How the items of a block are called in a list, with their kind of wood and so on. */
export function itemLabel ({ block, entity }: Part): string {
  const variants = variantsOf(block).filter(([, value]) => typeof value === 'string'), color = block.name === 'bed' ? numberIn(entity?.['color']) : undefined
  const said = [...variants.map(([key, value]) => `${key}=${value}`), ...color ? [`color=${color}`] : []]
  return `${itemName(block.name)}${said.length ? `[${said.join(',')}]` : ''}`
}

/** How many items it takes: one for two halves, and two for two slabs. */
export const itemsFor = (part: Part): number => isAir(part.block) || otherHalf(part.block)?.isSecond ? 0 : isDouble(part.block) ? 2 : 1
