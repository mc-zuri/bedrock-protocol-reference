// A test case: a column as the server sent it, what has changed in it, and the same column when the server sent it again.
import { Wire, type AnyPacket, type PacketIn, type Vec3 } from '@bedrock-reference/core'
import { handlePacket } from '../src/handlers/index.ts'
import { blockName, columnKey, createContext, createState, runtimeIdAt, type Context, type State } from '../src/state.ts'

/** The same packet twice: what minecraft-data reads, with the length of its bytes instead of them, and as it came. */
export interface CasePacket { name: string, params: unknown, hex: string }

export interface ColumnCase {
  name: string
  column: { x: number, z: number }
  packets: CasePacket[]
  updates: CasePacket[]
  /** The column with the updates, as the server has it. */
  again: CasePacket[]
  /** And as it is sent to a client that has a cache, with the blobs that it needs. */
  cached: CasePacket[]
  /** The entities that blocks of the column were, by their unique id in `add_entity`. */
  entities: string[]
  /** What the updates have changed, by `blockKey`. */
  blocks: Record<string, string>
}

export interface CaseFile {
  version: string
  /** The server that they are from. */
  build: string
  /** The runtime ids of blocks are hashes. */
  hashes: boolean
  columns: ColumnCase[]
  /** Packets by themselves, written by the server of the version. */
  alone: CasePacket[]
}

/** Without the bytes of chunks: the fixtures have the packet itself for them. */
export const readable = (value: unknown): unknown => {
  if (Buffer.isBuffer(value)) return `${value.length} bytes`
  if (Array.isArray(value)) return value.map(readable)
  if (typeof value !== 'object' || value === null) return value
  return Object.fromEntries(Object.entries(value).map(([key, v]) => [key, readable(v)]))
}

export function setup (version: string, hashes: boolean): { wire: Wire, context: Context } {
  const context = createContext(version)
  context.registry.handleStartGame({ block_network_ids_are_hashes: hashes })
  return { wire: new Wire(version), context }
}

export async function play (packets: AnyPacket[], state: State, context: Context): Promise<State> {
  for (const packet of packets) await handlePacket(packet as PacketIn, state, context)
  return state
}

/** All blocks of a column that are not air, by their place. */
export function blocksOf (state: State, context: Context, { x, z }: { x: number, z: number }): Record<string, string> {
  const column = state.columns.get(columnKey(x, z)), blocks: Record<string, string> = {}
  if (!column) throw new Error(`No column ${x} ${z}`)
  for (let layer = 0; layer < 2; layer++) {
    for (let i = column.minCY * 4096; i < column.maxCY * 4096; i++) {
      const at: Vec3 = { x: x * 16 + (i & 15), y: i >> 8, z: z * 16 + ((i >> 4) & 15) }
      const id = runtimeIdAt(state, context, at, layer)
      const name = id === undefined ? 'air' : blockName(context, id)
      if (name !== 'air') blocks[`${at.x} ${at.y} ${at.z}${layer ? ' layer 1' : ''}`] = name
    }
  }
  return blocks
}

export const emptyWorld = (version: string): State => createState(version)
