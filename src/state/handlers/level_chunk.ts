import { blobsIn, expectSections, readColumn } from '../columns.ts'
import type { Handler } from './handler.ts'

/** A column: with its sections before 1.18, and only its biomes from then on. */
export const levelChunk: Handler<'level_chunk'> = ({ world }, packet) => {
  const hashes = packet.cache_enabled ? blobsIn(packet) : []
  world.unanswered.push(...hashes)
  expectSections(packet, world)
  readColumn({ kind: 'column', packet, hashes: hashes.map(String) }, world)
}
