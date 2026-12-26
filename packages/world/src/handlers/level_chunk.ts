import { blobsIn, readColumn } from '../columns.ts'
import type { Handler } from './handler.ts'

/** A column: with its sections before 1.18, and only its biomes from then on. */
export const levelChunk: Handler<'level_chunk'> = async (packet, state, context) => {
  const hashes = packet.cache_enabled ? blobsIn(packet) : []
  state.unanswered.push(...hashes)
  await readColumn({ kind: 'column', packet, hashes: hashes.map(String) }, state, context)
}
