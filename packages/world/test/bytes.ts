// Chunks of 1.21.0, small enough to write by hand.
import { id } from './receive.ts'

function varint (value: number): number[] {
  const bytes: number[] = []
  for (; value > 127; value >>>= 7) bytes.push(value & 127 | 128)
  return [...bytes, value]
}

/** A section of one block: version 9, one layer, its y, no bits for each block, and the block (zigzag). */
export const sectionOf = (name: string, y: number): Buffer => Buffer.from([9, 1, y & 255, 1, ...varint(id(name) * 2)])
/** The biomes of 24 sections: plains, and the same as the one before for the others. */
export const BIOMES = Buffer.from([1, 2, ...Array<number>(23).fill(255)])
/** After the biomes: no border blocks. */
export const BORDER = Buffer.from([0])
