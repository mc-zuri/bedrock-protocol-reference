// What the demo does with the columns of prismarine-chunk beside reading them: sends them, and keeps them in files.
import type { Column } from 'prismarine-chunk'
import type { Registry } from 'prismarine-registry'

export interface Blobs { get: (hash: unknown) => { buffer: Buffer } | undefined, set: (hash: unknown, blob: { buffer: Buffer }) => unknown, has: (hash: unknown) => boolean }
interface Section { toObject: () => { palette: Array<Array<{ stateId: number }>> } }
export interface SentColumn extends Column {
  sections: Array<Section | undefined>
  getSectionAtIndex: (y: number) => Section | undefined
  toObject: () => object
  networkEncodeNoCache: () => Promise<Buffer>
  networkEncode: (blobs: Blobs) => Promise<{ blobs: Array<{ hash: unknown }>, payload: Buffer }>
  networkEncodeSubChunkNoCache: (y: number) => Promise<Buffer>
  networkEncodeSubChunk: (y: number, blobs: Blobs) => Promise<[hash: bigint, payload: Buffer]>
}
export type SentColumnClass = (new (at: { x: number, z: number }) => SentColumn) & { fromJson: (json: string) => SentColumn }

type Palettes = Array<{ palette: Array<Array<{ stateId: number }>> } | null | undefined>
const mapped = (sections: Palettes, id: (stateId: number) => number): Palettes =>
  sections.map(section => section && { ...section, palette: section.palette.map(layer => layer.map(entry => ({ ...entry, stateId: id(entry.stateId) }))) })

/** The states of a session have hashes or numbers; in a file they have their numbers, for a session of either kind. */
export function filesOf (registry: Registry, Column: SentColumnClass): { write: (column: SentColumn) => string, read: (json: string) => SentColumn } {
  const { blockStates } = registry as Registry & { blockStates: Array<{ stateId: number }> }, numbers = new Map(blockStates.map(({ stateId }, i) => [stateId, i]))
  const air = registry.blocksByName['air']?.defaultState ?? 0
  return {
    write: column => {
      const object = column.toObject() as { sections: Palettes }
      return JSON.stringify({ ...object, sections: mapped(object.sections, id => numbers.get(id) ?? numbers.get(air)!) }, (_, value: unknown) => typeof value === 'bigint' ? String(value) : value)
    },
    read: json => {
      const object = JSON.parse(json) as { sections: Palettes }
      return Column.fromJson(JSON.stringify({ ...object, sections: mapped(object.sections, number => blockStates[number]?.stateId ?? air) }))
    }
  }
}
