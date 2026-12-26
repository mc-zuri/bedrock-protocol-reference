// Which of its block's states an item is. The server tells it by the block's runtime id: a number in the list of all
// states, or from 1.19.80, on servers that are set so, a hash of the state.
import nbt from 'prismarine-nbt'
import { compound, root, string, type Tagged } from './nbt.ts'

export interface BlockState { name: string, states: Tagged }

export class Blocks {
  private readonly states: readonly BlockState[]
  /** By name: the numbers and the hashes of its states, in their order. */
  private readonly ids = new Map<string, Array<[number: number, hash: number]>>()

  constructor (states: readonly BlockState[]) { this.states = states }

  /** 4 for acacia among the planks; undefined when the id is not of this block. */
  variantOf (name: string, blockId: number): number | undefined {
    let ids = this.ids.get(name)
    if (!ids) {
      ids = this.states.flatMap((state, number): Array<[number, number]> => state.name === name ? [[number, hashOf(state)]] : [])
      this.ids.set(name, ids)
    }
    const index = ids.findIndex(([number, hash]) => blockId === number || blockId === hash)
    return index < 0 ? undefined : index
  }
}

/** FNV-1a of the state's NBT, as the server makes it. */
function hashOf ({ name, states }: BlockState): number {
  const sorted = Object.fromEntries(Object.entries(states).sort(([a], [b]) => a < b ? -1 : 1))
  let hash = 0x811c9dc5
  for (const byte of nbt.writeUncompressed(root({ name: string(`minecraft:${name}`), states: compound(sorted) }), 'little')) hash = Math.imul(hash ^ byte, 0x01000193)
  return hash | 0
}
