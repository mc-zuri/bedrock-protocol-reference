// The part of prismarine-chunk that is used here (tsconfig.json has the path): its own types do not fit this strict check.
import type { Registry } from 'prismarine-registry'

interface Place { x: number, y: number, z: number, /** the layer */ l?: number }

export interface Column {
  x: number
  z: number
  /** The lowest section, and the one after the highest. */
  minCY: number
  maxCY: number
  /** By the height of a block in it; undefined where nothing has come. */
  getSection: (at: { y: number }) => { palette: Array<Array<{ stateId: number }>> } | undefined
  getBlockStateId: (at: Place) => number | undefined
  setBlockStateId: (at: Place, id: number) => void
  networkDecodeNoCache: (payload: Buffer, sections: number) => void
  networkDecode: (hashes: string[], store: { has: (hash: string) => boolean, get: (hash: string) => { buffer: Buffer | undefined } }, payload: Buffer) => Promise<unknown>
  networkDecodeSubChunkNoCache: (y: number, payload: Buffer) => Promise<void>
}
export type ColumnClass = new (at: { x: number, z: number }) => Column

export default function prismarineChunk (registry: Registry): ColumnClass
