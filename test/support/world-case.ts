// A test case: a column as the server sent it, what has changed in it, and the same column when the server sent it again.
import { settled } from '../../src/client/clock.ts'
import type { Vec3 } from '../../src/protocol/packets.ts'
import { Wire, type AnyPacket, type PacketIn } from '../../src/protocol/wire.ts'
import { applyPacket } from '../../src/state/handlers/index.ts'
import { createGlobals, type ClientState, type Globals } from '../../src/state/state.ts'
import { blockName, columnKey, runtimeIdAt } from '../../src/state/world.ts'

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

/** Texts that are not one of a few names. */
const FREE = /name|text|command|output|data_field|nbt|hash|string/

/** The names, the yes and no, and the signs of numbers that a packet has. */
export function formsOf (value: unknown, path: string): string[] {
  if (Buffer.isBuffer(value) || value === null) return []
  if (Array.isArray(value)) return [`${path} ${value.length ? 'some' : 'none'}`, ...value.flatMap(v => formsOf(v, `${path}[]`))]
  if (typeof value === 'object') return Object.entries(value).flatMap(([key, v]) => /nbt|input_data/.test(key) ? [] : formsOf(v, `${path}.${key}`))
  if (typeof value === 'number' || typeof value === 'bigint') return [`${path} ${value < 0 ? '-' : value > 0 ? '+' : '0'}`]
  return FREE.test(path.slice(path.lastIndexOf('.'))) && typeof value === 'string' ? [path] : [`${path} ${String(value as string | boolean | undefined)}`]
}

export function setup (version: string, hashes: boolean): { wire: Wire, globals: Globals } {
  const globals = createGlobals(version)
  globals.registry.handleStartGame({ block_network_ids_are_hashes: hashes })
  return { wire: new Wire(version), globals }
}

/** The state after the packets: a new one, or what an earlier play has left. */
export async function play (packets: AnyPacket[], state: ClientState): Promise<ClientState> {
  for (const packet of packets) applyPacket(state, packet as PacketIn)
  await settled()
  for (const problem of state.problems) throw problem
  return state
}

/** All blocks of a column that are not air, by their place. */
export function blocksOf ({ world }: ClientState, { x, z }: { x: number, z: number }): Record<string, string> {
  const column = world.columns.get(columnKey(x, z)), blocks: Record<string, string> = {}
  if (!column) throw new Error(`No column ${x} ${z}`)
  for (const layer of [0, 1] as const) {
    for (let i = column.minCY * 4096; i < column.maxCY * 4096; i++) {
      const at: Vec3 = { x: x * 16 + (i & 15), y: i >> 8, z: z * 16 + ((i >> 4) & 15) }
      const id = runtimeIdAt(world, at, layer)
      const name = id === undefined ? 'air' : blockName(world, id)
      if (name !== 'air') blocks[`${at.x} ${at.y} ${at.z}${layer ? ' layer 1' : ''}`] = name
    }
  }
  return blocks
}
