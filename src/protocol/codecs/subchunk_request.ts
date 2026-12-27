import type { Dimension } from '../enums.ts'
import type { PacketsOut } from '../packets.ts'
import type { VersionInfo } from '../version-info.ts'

export interface WantedSections {
  readonly x: number
  readonly z: number
  readonly dimension: Dimension
  readonly sections: readonly number[]
}

/** Asks for the sections of a column. 1.18.0 needs a packet for each. */
export function subchunkRequests ({ x, z, dimension, sections }: WantedSections, { subchunkRequestForm }: Pick<VersionInfo, 'subchunkRequestForm'>): Array<PacketsOut['subchunk_request']> {
  if (subchunkRequestForm === 'single') return sections.map(y => ({ dimension, x, y, z }))
  // from 1.26.30 a place is x, y and z, before it dx, dy and dz
  return [{ dimension, origin: { x, y: 0, z }, requests: sections.map(y => ({ x: 0, y, z: 0, dx: 0, dy: y, dz: 0 })) }]
}
