// The blocks around the player: the columns, and what is known of single blocks.
import prismarineChunk, { type Column, type ColumnClass } from 'prismarine-chunk'
import type { BlockState, Registry } from 'prismarine-registry'
import { BlockLayer, Dimension } from '../protocol/enums.ts'
import { shortName } from '../protocol/items.ts'
import type { NBT, PacketsIn, Vec3 } from '../protocol/packets.ts'

/** A block that is an entity for some time: sand that falls. */
export interface Falling { position: Vec3, transition: string | number, runtimeId: number }

/** A column, or one of its sections, that came as hashes of blobs. */
export type Waiting =
  | { kind: 'column', packet: PacketsIn['level_chunk'], hashes: string[] }
  | { kind: 'section', x: number, y: number, z: number, hashes: string[], payload: Buffer }

/** Sections that the client has to ask for: from 1.18 a column comes without them. */
export interface Wanted { x: number, z: number, dimension: Dimension, sections: number[] }

export interface WorldState {
  /** The blocks of the version, by their runtime ids: the session's. */
  registry: Registry
  Column: ColumnClass
  dimension: Dimension
  /** By `columnKey`. */
  columns: Map<string, Column>
  /** The sections of a column with only air, of which the server sends no data: by `columnKey`. */
  air: Map<string, Set<number>>
  /** When blocks of a column have come last, by `columnKey`: `loads` then. */
  loaded: Map<string, number>
  /** How often blocks of any column have come. */
  loads: number
  /** Sections beside the player that were not there when it saw its own, and are solid for its first move: by `columnKey`. */
  unread: Map<string, Set<number>>
  /** The NBT of signs, chests, beds and so on, by `blockKey`. */
  blockEntities: Map<string, NBT>
  /** How much of a block breaks in a tick, by `blockKey`: 1 is all of it. */
  breaking: Map<string, number>
  /** How many players have a chest open, by `blockKey`. */
  viewers: Map<string, number>
  /** By the unique id of the entity, as `add_entity` has it. */
  falling: Map<bigint, Falling>
  /** What the client has kept of columns, by hash. */
  blobs: Map<string, Buffer>
  waiting: Waiting[]
  /** What the server has changed in those since, by the block's key and layer. */
  changed: Map<string, { position: Vec3, runtimeId: number, layer: BlockLayer }>
  /** Hashes that the server has sent, and that the client has not answered yet. */
  unanswered: bigint[]
  wanted: Wanted[]
  /** The session's list: columns that could not be read. */
  problems: Error[]
}

export const createWorld = (registry: Registry, problems: Error[] = []): WorldState => ({
  registry,
  Column: prismarineChunk(registry),
  dimension: Dimension.Overworld,
  columns: new Map(),
  air: new Map(),
  loaded: new Map(),
  loads: 0,
  unread: new Map(),
  blockEntities: new Map(),
  breaking: new Map(),
  viewers: new Map(),
  falling: new Map(),
  blobs: new Map(),
  waiting: [],
  changed: new Map(),
  unanswered: [],
  wanted: [],
  problems
})

export const blockKey = ({ x, y, z }: Vec3): string => `${x} ${y} ${z}`
export const columnKey = (x: number, z: number): string => `${x} ${z}`

/** Protodef has a 64 bit number as a bigint or as its two halves. */
export const hashOf = (hash: unknown): bigint => BigInt.asUintN(64, BigInt(String(typeof hash === 'object' && hash !== null ? hash.valueOf() : hash)))

export function columnAt ({ columns, Column }: WorldState, x: number, z: number): Column {
  const known = columns.get(columnKey(x, z))
  if (known) return known
  const column = new Column({ x, z })
  columns.set(columnKey(x, z), column)
  return column
}

/** Changes a block of a column that is there. Layer 1 has the water of a waterlogged block. */
export function setBlock ({ columns }: WorldState, { x, y, z }: Vec3, runtimeId: number, layer: BlockLayer = BlockLayer.Normal): void {
  columns.get(columnKey(x >> 4, z >> 4))?.setBlockStateId({ x: x & 15, y, z: z & 15, l: layer }, runtimeId)
}

/** The runtime id of a block; undefined where the server has not sent it yet. */
export function runtimeIdAt ({ columns, air, registry, changed }: WorldState, { x, y, z }: Vec3, layer: BlockLayer = BlockLayer.Normal): number | undefined {
  const key = columnKey(x >> 4, z >> 4)
  const known = columns.get(key)?.getBlockStateId({ x: x & 15, y, z: z & 15, l: layer })
  return known ?? (air.get(key)?.has(y >> 4) ? registry.blocksByName['air']?.defaultState : changed.size ? changed.get(`${blockKey({ x, y, z })} ${layer}`)?.runtimeId : undefined)
}

/** Whether the client asks for the sections: -1 and -2 before 1.26.40, then a field that is there or not. */
export const asks = (packet: PacketsIn['level_chunk']): boolean => packet.sub_chunk_count < 0 || packet.highest_subchunk_count !== undefined

const waitsFor = ({ waiting }: WorldState, position: Vec3): boolean => {
  const [x, y, z] = [position.x >> 4, position.y >> 4, position.z >> 4]
  return waiting.some(at => at.kind === 'column' ? !asks(at.packet) && at.packet.x === x && at.packet.z === z : at.x === x && at.y === y && at.z === z)
}

/** The server changes a block. In a section that it has yet to send it changes nothing: what comes has the change. In one that waits for its blobs it is made when they are there. */
export function changeBlock (world: WorldState, position: Vec3, runtimeId: number, layer: BlockLayer = BlockLayer.Normal): void {
  if (waitsFor(world, position)) world.changed.set(`${blockKey(position)} ${layer}`, { position, runtimeId, layer })
  else if (!world.air.has(columnKey(position.x >> 4, position.z >> 4)) || runtimeIdAt(world, position) !== undefined) setBlock(world, position, runtimeId, layer)
}

/** The blobs have come: makes the changes that have waited for them. */
export function makeChanges (world: WorldState): void {
  for (const [key, { position, runtimeId, layer }] of world.changed) {
    if (waitsFor(world, position)) continue
    world.changed.delete(key)
    setBlock(world, position, runtimeId, layer)
  }
}

/** The block with a runtime id: the number of its state, or a hash when the server says so. */
export function blockState ({ registry }: WorldState, runtimeId: number): BlockState {
  const state = registry.blockStatesByStateId[runtimeId]
  if (!state) throw new Error(`No block has the runtime id ${runtimeId}`)
  return state
}

/** Whether it stops a body. */
export function isSolid (world: WorldState, runtimeId: number): boolean {
  const known = world.registry.blockCollisionShapes?.blocks[blockState(world, runtimeId).name.replace('minecraft:', '')]
  return known === undefined || [known].flat().some(id => world.registry.blockCollisionShapes?.shapes[id]?.length)
}

/** A kind of block: `{ name: 'oak_log', states: { pillar_axis: 'x' } }`. */
export interface BlockKind { name: string, states: Record<string, string | number> }
/** A block, and where it is. */
export interface Block extends BlockKind { position: Vec3 }

export function blockKind (world: WorldState, runtimeId: number): BlockKind {
  const { name, states } = blockState(world, runtimeId)
  return { name: shortName(name), states: Object.fromEntries(Object.entries(states).map(([key, { value }]) => [key, value])) }
}

/** "oak_log[pillar_axis=x]" */
export function blockName (world: WorldState, runtimeId: number): string {
  const { name, states } = blockKind(world, runtimeId), said = Object.entries(states).map(([key, value]) => `${key}=${value}`).sort()
  return `${name}${said.length ? `[${said.join(',')}]` : ''}`
}
