// Buildings as the game keeps them in `.mcstructure` files.
import nbt from 'prismarine-nbt'
import { ActionError } from '../errors.ts'
import { compound, compoundIn, compounds, compoundsIn, int, root, string, stringIn, type Tagged } from '../protocol/nbt.ts'
import { shortName } from '../protocol/items.ts'
import type { NBT, Tag, Vec3 } from '../protocol/packets.ts'
import { itemLabel, itemsFor } from './survey.ts'
import { blockKey, blockState, runtimeIdAt, type BlockKind, type WorldState } from '../state/world.ts'

const ints = (value: number[]) => ({ type: 'list', value: { type: 'int', value } }) as unknown as Tag
const intsIn = (tag: Tag | undefined): number[] | undefined => tag?.type === 'list' && tag.value.type === 'int' ? tag.value.value as number[] : undefined

/** What a cell of a building has; nothing is said about one that is left as it is. */
export interface Part { block: BlockKind, /** What a chest or a sign has besides its states. */ entity: Tagged | undefined }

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
    const low = { x: Math.min(from.x, to.x), y: Math.min(from.y, to.y), z: Math.min(from.z, to.z) }, size = { x: Math.abs(to.x - from.x) + 1, y: Math.abs(to.y - from.y) + 1, z: Math.abs(to.z - from.z) + 1 }
    const palette = new Map<number, number>(), cells: number[] = [], entities = new Map<number, Tagged>()
    for (let x = 0; x < size.x; x++) for (let y = 0; y < size.y; y++) for (let z = 0; z < size.z; z++) {
      const at = { x: low.x + x, y: low.y + y, z: low.z + z }, id = runtimeIdAt(world, at), entity = world.blockEntities.get(blockKey(at))
      if (id === undefined) throw new ActionError('not_possible', `The server has not sent the block at ${blockKey(at)}`)
      if (!palette.has(id)) palette.set(id, palette.size)
      if (entity) entities.set(cells.length, entity.value as Tagged)
      cells.push(palette.get(id)!)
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
