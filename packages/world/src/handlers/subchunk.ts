import type { PacketsIn } from '@bedrock-reference/core'
import { readSection } from '../columns.ts'
import { columnKey, hashOf } from '../state.ts'
import type { Handler } from './handler.ts'

interface Section { x: number, y: number, z: number, result: string | number | undefined, payload: Buffer | undefined, blob: unknown }

/** 1.18.0 has one section in a packet, later versions a list around a place. */
function sectionsIn (packet: PacketsIn['subchunk']): Section[] {
  const { origin, entries, x = 0, y = 0, z = 0 } = packet
  if (!origin || !entries) return [{ x, y, z, result: packet.request_result, payload: packet.data, blob: packet.blob_id }]
  return entries.map(entry => ({ x: origin.x + entry.dx, y: origin.y + entry.dy, z: origin.z + entry.dz, result: entry.result, payload: entry.payload, blob: 'blob_id' in entry ? entry.blob_id : undefined }))
}

/** The sections that the client has asked for. One of only air has no data. */
export const subchunk: Handler<'subchunk'> = async (packet, state, context) => {
  for (const { x, y, z, result, payload = Buffer.alloc(0), blob } of sectionsIn(packet)) {
    if (result === 'success_all_air') state.air.get(columnKey(x, z))?.add(y)
    if (result !== 'success') continue
    const hashes = packet.cache_enabled ? [hashOf(blob)] : []
    state.unanswered.push(...hashes)
    await readSection({ kind: 'section', x, y, z, hashes: hashes.map(String), payload }, state, context)
  }
}
