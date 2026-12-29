// What the block of a crafter tells of it.
import { numberIn } from '../protocol/nbt.ts'
import type { Vec3 } from '../protocol/packets.ts'
import { blockKey, type WorldState } from './world.ts'

export const CRAFTER_CELLS = 9

/** `shut` are the cells that take no items, and `crafts` is so for some ticks after it has crafted. */
export function crafterAt (world: WorldState, position: Vec3 | undefined): { shut: number[], crafts: boolean } {
  const { disabled_slots: bits, crafting_ticks_remaining: left } = (position && world.blockEntities.get(blockKey(position))?.value) ?? {}
  const mask = numberIn(bits) ?? 0
  return { shut: Array.from({ length: CRAFTER_CELLS }, (_, cell) => cell).filter(cell => mask >> cell & 1), crafts: (numberIn(left) ?? 0) > 0 }
}
