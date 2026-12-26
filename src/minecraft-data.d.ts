// The parts of minecraft-data that are used here.
declare module 'minecraft-data' {
  export type Json = string | number | boolean | null | Json[] | { [key: string]: Json }

  interface BedrockData {
    version: { version: number }
    protocol?: { types: Record<string, Json> }
    itemsByName?: Record<string, { displayName: string, stackSize: number, maxDurability?: number }>
    blockStates?: import('../src/blocks.ts').BlockState[]
  }

  export default function minecraftData (version: string): BedrockData | null
}
