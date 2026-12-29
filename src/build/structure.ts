// Buildings as the game keeps them in `.mcstructure` files.
import nbt from 'prismarine-nbt'
import { ActionError } from '../errors.ts'
import { compound, compoundIn, compounds, compoundsIn, int, root, string, stringIn, type Tagged } from '../protocol/nbt.ts'
import { shortName } from '../protocol/items.ts'
import type { NBT, Tag, Vec3 } from '../protocol/packets.ts'
import { itemLabel, itemsFor } from './survey.ts'
import { blockKey, blockKind, blockState, runtimeIdAt, type BlockKind, type WorldState } from '../state/world.ts'

const ints = (value: number[]) => ({ type: 'list', value: { type: 'int', value } }) as unknown as Tag
const intsIn = (tag: Tag | undefined): number[] | undefined => tag?.type === 'list' && tag.value.type === 'int' ? tag.value.value as number[] : undefined

/** What a cell of a building has; nothing is said about one that is left as it is. */
export interface Part { block: BlockKind, /** What a chest or a sign has besides its states. */ entity: Tagged | undefined }

/** What to put into a cell: a block by its name, with those of its states that are not as usual. */
export type Drawn = string | { name: string, states?: Readonly<Record<string, string | number>> | undefined }

/** The runtime id of what is drawn. */
function idOf (world: WorldState, drawn: Drawn): number {
  const { name, states } = typeof drawn === 'string' ? { name: drawn, states: undefined } : drawn, { registry } = world, usual = registry.blocksByName[shortName(name)]?.defaultState
  if (usual === undefined) throw new ActionError('not_possible', `This version has no block ${name}`)
  if (!states) return usual
  const wanted = Object.entries({ ...blockKind(world, usual).states, ...states })
  const id = Object.keys(registry.blockStatesByStateId).map(Number).find(one => {
    if (shortName(registry.blockStatesByStateId[one]!.name) !== shortName(name)) return false
    const has = blockKind(world, one).states
    return wanted.every(([key, value]) => has[key] === value)
  })
  if (id !== undefined) return id
  throw new ActionError('not_possible', `There is no ${name} with ${JSON.stringify(states)}: it has ${JSON.stringify(blockKind(world, usual).states)}`)
}

export class Structure {
  readonly size: Vec3
  /** Its blocks as the file has them, with the types of their states. */
  private readonly palette: readonly Tagged[]
  private readonly kinds: readonly BlockKind[]
  /** For each cell the place in the palette: z goes first, then y, then x. Where it is -1 the building says nothing. */
  private readonly cells: readonly number[]
  private readonly entities: ReadonlyMap<number, Tagged>

  private constructor (size: Vec3, palette: readonly Tagged[], cells: readonly number[], entities: ReadonlyMap<number, Tagged>) {
    this.size = size
    this.palette = palette
    this.cells = cells
    this.entities = entities
    this.kinds = palette.map(({ name, states }) => ({ name: shortName(stringIn(name) ?? ''), states: Object.fromEntries(Object.entries(compoundIn(states) ?? {}).map(([key, tag]) => [key, tag!.value as string | number])) }))
  }

  /** Reads a file: `Structure.read(readFileSync('house.mcstructure'))`. */
  static read (file: Uint8Array): Structure {
    let tags: Tagged = {}
    try { tags = nbt.parseUncompressed(Buffer.from(file), 'little').value as Tagged } catch { /* it has no size then */ }
    const [x, y, z] = intsIn(tags['size']) ?? [], structure = compoundIn(tags['structure']), layers = structure?.['block_indices']
    const cells = layers?.type === 'list' && layers.value.type === 'list' ? (layers.value.value as Array<{ value: number[] }>)[0]?.value : undefined
    const { block_palette: blocks, block_position_data: data } = compoundIn(compoundIn(structure?.['palette'])?.['default']) ?? {}, palette = compoundsIn(blocks)
    if (!x || !y || !z || cells?.length !== x * y * z || cells.some(i => i >= palette.length)) throw new ActionError('not_possible', 'This is no .mcstructure file')
    const entities = Object.entries(compoundIn(data) ?? {}).flatMap(([i, tag]) => { const entity = compoundIn(compoundIn(tag)?.['block_entity_data']); return entity ? [[Number(i), entity] as const] : [] })
    return new Structure({ x, y, z }, palette, cells, new Map(entities))
  }

  /** What stands in the world between two corners. */
  static of (world: WorldState, from: Vec3, to: Vec3): Structure {
    const low = { x: Math.min(from.x, to.x), y: Math.min(from.y, to.y), z: Math.min(from.z, to.z) }, size = { x: Math.abs(to.x - from.x) + 1, y: Math.abs(to.y - from.y) + 1, z: Math.abs(to.z - from.z) + 1 }, entities = new Map<number, Tagged>()
    return Structure.made(world, size, entities, (cell, i) => {
      const at = { x: low.x + cell.x, y: low.y + cell.y, z: low.z + cell.z }, id = runtimeIdAt(world, at), entity = world.blockEntities.get(blockKey(at))
      if (id === undefined) throw new ActionError('not_possible', `The server has not sent the block at ${blockKey(at)}`)
      if (entity) entities.set(i, entity.value as Tagged)
      return id
    })
  }

  /** One of your own: `blockAt` says for each cell, from 0 0 0 on, what belongs there. */
  static design (world: WorldState, size: Vec3, blockAt: (cell: Vec3) => Drawn | undefined): Structure {
    const known = new Map<string, number>()
    return Structure.made(world, size, new Map(), cell => {
      const drawn = blockAt(cell)
      if (drawn === undefined) return undefined
      const key = JSON.stringify(drawn), id = known.get(key) ?? idOf(world, drawn)
      known.set(key, id)
      return id
    })
  }

  private static made (world: WorldState, size: Vec3, entities: ReadonlyMap<number, Tagged>, idAt: (cell: Vec3, i: number) => number | undefined): Structure {
    const palette = new Map<number, number>(), cells: number[] = []
    for (let x = 0; x < size.x; x++) for (let y = 0; y < size.y; y++) for (let z = 0; z < size.z; z++) {
      const id = idAt({ x, y, z }, cells.length)
      if (id !== undefined && !palette.has(id)) palette.set(id, palette.size)
      cells.push(id === undefined ? -1 : palette.get(id)!)
    }
    const blocks = [...palette.keys()].map(id => { const { name, states, version } = blockState(world, id); return { name: string(`minecraft:${shortName(name)}`), states: compound(states as unknown as Tagged), version: int(version!) } })
    return new Structure(size, blocks, cells, entities)
  }

  /** The file for it, which a structure block loads too. */
  write (): Buffer {
    const { size: { x, y, z }, cells, palette, entities } = this
    const data = Object.fromEntries([...entities].map(([i, entity]) => [String(i), compound({ block_entity_data: compound(entity) })]))
    return nbt.writeUncompressed(root({
      format_version: int(1),
      size: ints([x, y, z]),
      structure: compound({
        block_indices: { type: 'list', value: { type: 'list', value: [cells, cells.map(() => -1)].map(value => ({ type: 'int', value })) } } as unknown as Tag,
        entities: compounds([]),
        palette: compound({ default: compound({ block_palette: compounds([...palette]), block_position_data: compound(data) }) })
      }),
      structure_world_origin: ints([0, 0, 0])
    }) as NBT, 'little')
  }

  /** What belongs into a cell, from 0 0 0 on; undefined outside and where the building says nothing. */
  at ({ x, y, z }: Vec3): Part | undefined {
    const { size, cells, kinds, entities } = this
    if (x < 0 || y < 0 || z < 0 || x >= size.x || y >= size.y || z >= size.z) return undefined
    const i = (x * size.y + y) * size.z + z, block = kinds[cells[i]!]
    return !block || block.name === 'structure_void' ? undefined : { block, entity: entities.get(i) }
  }

  /** What it takes, by the names of the items; those that have several kinds say which: "planks[wood_type=oak]". */
  materials (): Array<{ name: string, count: number }> {
    const counts = new Map<string, number>(), { size } = this
    for (let x = 0; x < size.x; x++) for (let y = 0; y < size.y; y++) for (let z = 0; z < size.z; z++) {
      const part = this.at({ x, y, z }), count = part ? itemsFor(part) : 0
      if (count) counts.set(itemLabel(part!), (counts.get(itemLabel(part!)) ?? 0) + count)
    }
    return [...counts].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count)
  }
}
