// What the client knows of the world: plain data and the columns. Handlers change it, packets are made from it.
import prismarineChunk, { type Column, type ColumnClass } from 'prismarine-chunk'
import prismarineRegistry, { type BlockState, type Registry } from 'prismarine-registry'
import type { NBT, PacketsIn, Vec3 } from '@bedrock-reference/core'

/** A block that is an entity for some time: sand that falls. */
export interface Falling { position: Vec3, transition: string | number, runtimeId: number }

/** A column, or one of its sections, that came as hashes of blobs. */
export type Waiting =
  | { kind: 'column', packet: PacketsIn['level_chunk'], hashes: string[] }
  | { kind: 'section', x: number, y: number, z: number, hashes: string[], payload: Buffer }

/** Sections that the client has to ask for: from 1.18 a column comes without them. */
export interface Wanted { x: number, z: number, dimension: number, sections: number[] }

export interface State {
  version: string
  dimension: number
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
}

export interface Context { registry: Registry, Column: ColumnClass }

export function createContext (version: string): Context {
  const registry = prismarineRegistry(`bedrock_${version}`)
  return { registry, Column: prismarineChunk(registry) }
}

export const createState = (version: string): State => ({
  version,
  dimension: 0,
  columns: new Map(),
  air: new Map(),
  blockEntities: new Map(),
  breaking: new Map(),
  viewers: new Map(),
  falling: new Map(),
  blobs: new Map(),
  waiting: [],
  unanswered: [],
  wanted: []
})

export const blockKey = ({ x, y, z }: Vec3): string => `${x} ${y} ${z}`
export const columnKey = (x: number, z: number): string => `${x} ${z}`

/** Protodef has a 64 bit number as a bigint or as its two halves. */
export const hashOf = (hash: unknown): bigint => BigInt.asUintN(64, BigInt(String(typeof hash === 'object' && hash !== null ? hash.valueOf() : hash)))

export function columnAt (state: State, { Column }: Context, x: number, z: number): Column {
  const known = state.columns.get(columnKey(x, z))
  if (known) return known
  const column = new Column({ x, z })
  state.columns.set(columnKey(x, z), column)
  return column
}

/** Changes a block of a column that is there. Layer 1 has the water of a waterlogged block. */
export function setBlock (state: State, { x, y, z }: Vec3, runtimeId: number, layer = 0): void {
  state.columns.get(columnKey(x >> 4, z >> 4))?.setBlockStateId({ x: x & 15, y, z: z & 15, l: layer }, runtimeId)
}

/** The runtime id of a block; undefined where the server has not sent it yet. */
export function runtimeIdAt (state: State, { registry }: Context, { x, y, z }: Vec3, layer = 0): number | undefined {
  const key = columnKey(x >> 4, z >> 4)
  const known = state.columns.get(key)?.getBlockStateId({ x: x & 15, y, z: z & 15, l: layer })
  return known ?? (state.air.get(key)?.has(y >> 4) ? registry.blocksByName['air']?.defaultState : undefined)
}

/** The block with a runtime id: the number of its state, or a hash when the server says so. */
export function blockState ({ registry }: Context, runtimeId: number): BlockState {
  const state = registry.blockStatesByStateId[runtimeId]
  if (!state) throw new Error(`No block has the runtime id ${runtimeId}`)
  return state
}

/** "oak_log[pillar_axis=x]" */
export function blockName (context: Context, runtimeId: number): string {
  const { name, states } = blockState(context, runtimeId)
  const said = Object.entries(states).map(([key, { value }]) => `${key}=${value}`).sort()
  return `${name.replace('minecraft:', '')}${said.length ? `[${said}]` : ''}`
}
