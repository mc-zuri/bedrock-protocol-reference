// The blocks around the player that stop the camera behind it: the page has only their meshes, and a ray on those would stop at water and plants.
import prismarineBlock, { type BlockClass } from 'prismarine-block'
import { runtimeIdAt } from '../../src/state/index.ts'
import type { Client } from '../../src/index.ts'
import type { Vec } from '../shared/messages.ts'
import type { Tell } from './feed.ts'

/** How far the camera may be from the player. */
const REACH = 16
/** The player cannot go through these, and the camera can. */
const SEE_THROUGH = /glass|_pane$|^iron_bars$|^ladder$/
const inBlock = (side: number): number => Math.max(0, Math.min(1, side))

export class Surroundings {
  private readonly client: Client
  private readonly tell: Tell
  private readonly Block: BlockClass
  /** By runtime id. */
  private readonly kinds = new Map<number, number>()
  private readonly boxes = new Map<string, number>([['[]', 0]])
  /** The boxes that the page has. */
  private readonly told = new Set<number>()
  /** The sections that the page has, or that it has to get again. */
  private readonly sections = new Map<string, Vec & { due: boolean }>()

  constructor (client: Client, tell: Tell) {
    this.client = client
    this.tell = tell
    this.Block = prismarineBlock(client.state.world.registry)
  }

  /** The page has none of them any more. */
  forget (): void {
    this.sections.clear()
    this.told.clear()
  }

  changed (test: (section: Vec) => boolean): void {
    for (const section of this.sections.values()) if (test(section)) section.due = true
  }

  /** Tells a few of those that are new or have changed. */
  tick (): void {
    const { player: { position } } = this.client, near = new Set<string>()
    const range = (at: number) => Array.from({ length: ((at + REACH) >> 4) - ((at - REACH) >> 4) + 1 }, (_, i) => ((at - REACH) >> 4) + i)
    for (const x of range(position.x)) for (const y of range(position.y)) for (const z of range(position.z)) {
      const key = `${x} ${y} ${z}`
      near.add(key)
      if (!this.sections.has(key)) this.sections.set(key, { x, y, z, due: true })
    }
    for (const key of this.sections.keys()) if (!near.has(key)) this.sections.delete(key)
    for (const section of [...this.sections.values()].filter(({ due }) => due).slice(0, 4)) {
      section.due = false
      this.send(section)
    }
  }

  private send ({ x, y, z }: Vec): void {
    const { state: { world } } = this.client, cells = new Uint16Array(4096), boxes: Array<[number, number[][]]> = []
    if (world.columns.get(`${x} ${z}`)?.getSection({ y: y * 16 })) {
      for (let i = 0; i < cells.length; i++) {
        const id = runtimeIdAt(world, { x: x * 16 + (i & 15), y: y * 16 + (i >> 8), z: z * 16 + ((i >> 4) & 15) })
        cells[i] = id === undefined ? 0 : this.kindOf(id)
      }
    }
    for (const kind of new Set(cells)) {
      if (!kind || this.told.has(kind)) continue
      this.told.add(kind)
      boxes.push([kind, JSON.parse([...this.boxes.keys()][kind]!) as number[][]])
    }
    this.tell('shapes', { x, y, z, boxes, ...(cells.some(Boolean) && { cells: cells.buffer }) })
  }

  private kindOf (id: number): number {
    const known = this.kinds.get(id)
    if (known !== undefined) return known
    const { name, shapes = [] } = this.Block.fromStateId(id, 0)
    const boxes = SEE_THROUGH.test(name) ? [] : shapes.map(box => box.map(inBlock)).filter(([x1, y1, z1, x2, y2, z2]) => x1! < x2! && y1! < y2! && z1! < z2!)
    const text = JSON.stringify(boxes), kind = this.boxes.get(text) ?? this.boxes.size
    this.boxes.set(text, kind)
    this.kinds.set(id, kind)
    return kind
  }
}
