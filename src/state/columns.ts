// Reads columns and sections, with their blobs from the cache.
import { Dimension, toDimension } from '../protocol/enums.ts'
import type { PacketsIn } from '../protocol/packets.ts'
import { columnAt, columnKey, hashOf, type Waiting, type WorldState } from './world.ts'

/** The nether and the end begin at section 0, and this is how many they have. */
const SECTIONS: Partial<Record<Dimension, number>> = { [Dimension.Nether]: 8, [Dimension.End]: 16 }

export function blobsIn ({ blobs = [] }: PacketsIn['level_chunk']): bigint[] {
  return (Array.isArray(blobs) ? blobs : blobs.hashes).map(hashOf)
}

/** prismarine-chunk has read all when it returns: its promise only says what has gone wrong. */
function reading (promise: Promise<unknown>, { problems }: WorldState): void { promise.catch((error: unknown) => { problems.push(error as Error) }) }

/** The blobs of a column or section; undefined, and it waits, when one is missing. */
function blobsOf (waiting: Waiting, world: WorldState): Buffer[] | undefined {
  const blobs = waiting.hashes.flatMap(hash => world.blobs.get(hash) ?? [])
  if (blobs.length === waiting.hashes.length) return blobs
  world.waiting.push(waiting)
  return undefined
}

/** Whether the client asks for the sections: -1 and -2 before 1.26.40, then a field that is there or not. */
const asks = (packet: PacketsIn['level_chunk']): boolean => packet.sub_chunk_count < 0 || packet.highest_subchunk_count !== undefined

/** `highest_subchunk_count` is a count, but from 1.19.20 to 1.26.20 the index of the highest section that is not only air. */
const highestIsIndex = ({ registry: { version } }: WorldState): boolean => version['>=']('1.19.20') && version['<']('1.26.30')

/** What the column says of its sections: which the client has to ask for, and which are only air. */
export function expectSections (packet: PacketsIn['level_chunk'], world: WorldState): void {
  const { x, z, dimension: rawDimension, highest_subchunk_count: highest, sub_chunk_count: sent } = packet
  const dimension = toDimension(rawDimension, world.dimension)
  const column = columnAt(world, x, z)
  const lowest = SECTIONS[dimension] === undefined ? column.minCY : 0
  const count = !asks(packet) ? sent : highest === undefined ? SECTIONS[dimension] ?? column.maxCY - lowest : highest + (highestIsIndex(world) ? 1 : 0)
  const sections = Array.from({ length: column.maxCY - lowest }, (_, i) => lowest + i)
  world.air.set(columnKey(x, z), new Set(sections.slice(count)))
  if (asks(packet) && !world.wanted.some(w => w.x === x && w.z === z)) world.wanted.push({ x, z, dimension, sections: sections.slice(0, count) })
}

export function readColumn (waiting: Extract<Waiting, { kind: 'column' }>, world: WorldState): void {
  const { packet, hashes } = waiting
  const column = columnAt(world, packet.x, packet.z)
  const blobs = blobsOf(waiting, world)
  if (!blobs) return
  if (blobs.length && column.minCY === 0) {
    // before 1.18 a blob is as the world saves it: the names of the blocks, not their runtime ids
    reading(column.networkDecode(hashes, { has: hash => world.blobs.has(hash), get: hash => ({ buffer: world.blobs.get(hash) }) }, packet.payload), world)
  } else {
    try {
      column.networkDecodeNoCache(Buffer.concat([...blobs, packet.payload]), asks(packet) ? -1 : packet.sub_chunk_count)
    } catch (error) {
      world.problems.push(error as Error)
    }
  }
}

export function readSection (waiting: Extract<Waiting, { kind: 'section' }>, world: WorldState): void {
  const blobs = blobsOf(waiting, world)
  if (blobs) reading(columnAt(world, waiting.x, waiting.z).networkDecodeSubChunkNoCache(waiting.y, Buffer.concat([...blobs, waiting.payload])), world)
}
