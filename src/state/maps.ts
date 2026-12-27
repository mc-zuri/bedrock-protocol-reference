// The maps that the client knows, and those that it asks for.
import { longIn } from '../protocol/nbt.ts'
import type { ClientState } from './state.ts'

export interface MapsState {
  /** The server has said something of them, or has been asked. */
  known: Set<bigint>
  /** Their picture was the first that the client has heard of them. */
  wanted: bigint[]
}

/** What the client asks for now: also the maps among the player's items that it does not know. */
export function wantedMaps ({ maps: { known, wanted }, inventory }: ClientState): bigint[] {
  const ids = wanted.splice(0)
  for (const { name, nbt } of inventory.slots.values()) {
    const id = name === 'filled_map' ? longIn(nbt?.value['map_uuid']) : undefined
    if (id === undefined || known.has(id)) continue
    known.add(id)
    ids.push(id)
  }
  return ids
}
