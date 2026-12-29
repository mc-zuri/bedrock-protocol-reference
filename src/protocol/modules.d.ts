// The parts of minecraft-data and prismarine-registry that are used here.
declare module 'minecraft-data' {
  export type Json = string | number | boolean | null | Json[] | { [key: string]: Json }

  interface BedrockData {
    version: { version: number }
    protocol?: { types: Record<string, Json> }
  }

  /** prismarine-registry's own types name it. */
  export interface IndexedData { version: { version: number } }

  /** The boxes of blocks by the name of the block: one for all its states, or one for each, in their order. */
  export interface BlockShapes {
    blocks: Partial<Record<string, number | number[]>>
    shapes: Partial<Record<string, ReadonlyArray<readonly number[]>>>
  }

  export default function minecraftData (version: string): BedrockData | null
}

/** All the data by edition and version, as minecraft-data's own index reads it. */
declare module 'minecraft-data/data.js' {
  import type { BlockShapes } from 'minecraft-data'
  const data: { bedrock: Partial<Record<string, { blockSelectionShapes?: BlockShapes }>> }
  export default data
}

declare module 'prismarine-registry' {
  import type { BlockShapes } from 'minecraft-data'
  export interface ItemState { name: string, runtime_id: number }
  export interface BlockState { name: string, states: Record<string, { value: string | number }>, version?: number }

  /** What the server has: minecraft-data with the ids of start_game and item_registry. */
  export interface Registry {
  /** The texts of the game in English, by their names. */
  language: Readonly<Record<string, string>>
    version: Record<'>=' | '<', (version: string) => boolean> & { minecraftVersion: string }
    items: Record<number, { name: string }>
    itemsByName: Record<string, { id: number, displayName?: string, stackSize?: number, maxDurability?: number }>
    /** `states` are the runtime ids of its states, in their order: numbers, or hashes when the server says so. */
    blocksByName: Record<string, { states?: number[], defaultState?: number, hardness?: number | null }>
    /** What stops a body. */
    blockCollisionShapes?: BlockShapes | undefined
    /** What the crosshair meets, and has the outline. */
    blockSelectionShapes?: BlockShapes | undefined
    /** By runtime id. */
    blockStatesByStateId: Partial<Record<number, BlockState>>
    handleStartGame: (packet: { itemstates?: readonly ItemState[] | undefined, block_network_ids_are_hashes?: boolean | undefined }) => void
    handleItemRegistry: (packet: { itemstates: readonly ItemState[] }) => void
  }

  export default function prismarineRegistry (version: string): Registry
}
