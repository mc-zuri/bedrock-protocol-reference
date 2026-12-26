// Reads columns and sections, with their blobs from the cache.
import type { PacketsIn } from '@bedrock-reference/core'
import { columnAt, columnKey, hashOf, type Context, type State, type Waiting } from './state.ts'

/** The nether and the end begin at section 0, and this is how many they have. */
const SECTIONS: Partial<Record<number, number>> = { 1: 8, 2: 16 }

export function blobsIn ({ blobs = [] }: PacketsIn['level_chunk']): bigint[] {
  return (Array.isArray(blobs) ? blobs : blobs.hashes).map(hashOf)
}

/** The blobs of a column or section; undefined, and it waits, when one is missing. */
function blobsOf (waiting: Waiting, state: State): Buffer[] | undefined {
  const blobs = waiting.hashes.flatMap(hash => state.blobs.get(hash) ?? [])
  if (blobs.length === waiting.hashes.length) return blobs
  state.waiting.push(waiting)
  return undefined
}

export async function readColumn (waiting: Extract<Waiting, { kind: 'column' }>, state: State, context: Context): Promise<void> {
  const { packet, hashes } = waiting, { x, z } = packet
  const column = columnAt(state, context, x, z)
  // the client asks for the sections: -1 and -2 before 1.26.40, then a field that is there or not
  const asks = packet.sub_chunk_count < 0 || packet.highest_subchunk_count !== undefined
  const dimension = packet.dimension ?? state.dimension
  const lowest = SECTIONS[dimension] === undefined ? column.minCY : 0
  const count = !asks ? packet.sub_chunk_count : packet.highest_subchunk_count === undefined ? SECTIONS[dimension] ?? column.maxCY - lowest : packet.highest_subchunk_count + 1
  const sections = Array.from({ length: column.maxCY - lowest }, (_, i) => lowest + i)
  state.air.set(columnKey(x, z), new Set(sections.slice(count)))
  if (asks && !state.wanted.some(w => w.x === x && w.z === z)) state.wanted.push({ x, z, dimension, sections: sections.slice(0, count) })
  const blobs = blobsOf(waiting, state)
  if (!blobs) return
  if (blobs.length && column.minCY === 0) {
    // before 1.18 a blob is as the world saves it: the names of the blocks, not their runtime ids
    await column.networkDecode(hashes, { has: hash => state.blobs.has(hash), get: hash => ({ buffer: state.blobs.get(hash) }) }, packet.payload)
  } else column.networkDecodeNoCache(Buffer.concat([...blobs, packet.payload]), asks ? -1 : packet.sub_chunk_count)
}

export async function readSection (waiting: Extract<Waiting, { kind: 'section' }>, state: State, context: Context): Promise<void> {
  const blobs = blobsOf(waiting, state)
  if (blobs) await columnAt(state, context, waiting.x, waiting.z).networkDecodeSubChunkNoCache(waiting.y, Buffer.concat([...blobs, waiting.payload]))
}
