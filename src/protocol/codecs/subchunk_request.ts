import type { PacketsOut } from '../packets.ts'
import { schemaOf } from '../schema.ts'
import type { Wanted } from '../../state/world.ts'

/** Asks for the sections of a column. 1.18.0 needs a packet for each. */
export function subchunkRequests ({ x, z, dimension, sections }: Wanted, { version }: { version: string }): Array<PacketsOut['subchunk_request']> {
  if (schemaOf(version).protocol < 486) return sections.map(y => ({ dimension, x, y, z }))
  // from 1.26.30 a place is x, y and z, before it dx, dy and dz
  return [{ dimension, origin: { x, y: 0, z }, requests: sections.map(y => ({ x: 0, y, z: 0, dx: 0, dy: y, dz: 0 })) }]
}
