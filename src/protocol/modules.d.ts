// The parts of minecraft-data and prismarine-registry that are used here.
declare module 'minecraft-data' {
  export type Json = string | number | boolean | null | Json[] | { [key: string]: Json }

  interface BedrockData {
    version: { version: number }
    protocol?: { types: Record<string, Json> }
  }

  /** prismarine-registry's own types name it. */
  export interface IndexedData { version: { version: number } }

  export default function minecraftData (version: string): BedrockData | null
}

declare module 'prismarine-registry' {
  export interface ItemState { name: string, runtime_id: number }
  export interface BlockState { name: string, states: Record<string, { value: string | number }> }

  /** What the server has: minecraft-data with the ids of start_game and item_registry. */
  export interface Registry {
    version: Record<'>=' | '<', (version: string) => boolean>
    items: Record<number, { name: string }>
    itemsByName: Record<string, { id: number, displayName?: string, stackSize?: number, maxDurability?: number }>
    /** `states` are the runtime ids of its states, in their order: numbers, or hashes when the server says so. */
    blocksByName: Record<string, { states?: number[], defaultState?: number }>
    /** By runtime id. */
    blockStatesByStateId: Partial<Record<number, BlockState>>
    handleStartGame: (packet: { itemstates?: readonly ItemState[] | undefined, block_network_ids_are_hashes?: boolean | undefined }) => void
    handleItemRegistry: (packet: { itemstates: readonly ItemState[] }) => void
  }

  export default function prismarineRegistry (version: string): Registry
}
