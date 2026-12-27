// The blocks around the player: the columns, and what is known of single blocks.
import prismarineChunk, { type Column, type ColumnClass } from 'prismarine-chunk'
import type { BlockState, Registry } from 'prismarine-registry'
import { BlockLayer, Dimension } from '../protocol/enums.ts'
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
  blockEntities: new Map(),
  breaking: new Map(),
  viewers: new Map(),
  falling: new Map(),
  blobs: new Map(),
  waiting: [],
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
export function runtimeIdAt ({ columns, air, registry }: WorldState, { x, y, z }: Vec3, layer: BlockLayer = BlockLayer.Normal): number | undefined {
  const key = columnKey(x >> 4, z >> 4)
  const known = columns.get(key)?.getBlockStateId({ x: x & 15, y, z: z & 15, l: layer })
  return known ?? (air.get(key)?.has(y >> 4) ? registry.blocksByName['air']?.defaultState : undefined)
}

/** The server changes a block. In a section that it has yet to send it changes nothing: what comes has the change. */
export function changeBlock (world: WorldState, position: Vec3, runtimeId: number, layer?: BlockLayer): void {
  const [x, y, z] = [position.x >> 4, position.y >> 4, position.z >> 4]
  const sent = !world.air.has(columnKey(x, z)) || runtimeIdAt(world, position) !== undefined || world.waiting.some(at => at.kind === 'section' && at.x === x && at.y === y && at.z === z)
  if (sent) setBlock(world, position, runtimeId, layer)
}

/** The block with a runtime id: the number of its state, or a hash when the server says so. */
export function blockState ({ registry }: WorldState, runtimeId: number): BlockState {
  const state = registry.blockStatesByStateId[runtimeId]
  if (!state) throw new Error(`No block has the runtime id ${runtimeId}`)
  return state
}

/** "oak_log[pillar_axis=x]" */
export function blockName (world: WorldState, runtimeId: number): string {
  const { name, states } = blockState(world, runtimeId)
  const said = Object.entries(states).map(([key, { value }]) => `${key}=${value}`).sort()
  return `${name.replace('minecraft:', '')}${said.length ? `[${said.join(',')}]` : ''}`
}
