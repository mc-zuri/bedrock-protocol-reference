// Some packets name an entity by the id that it keeps, and not by the one it has in this session.
import type { ClientState } from './state.ts'

export const withUniqueId = (entities: ClientState['entities'], id: bigint): bigint | undefined => [...entities].find(([, { uniqueId }]) => uniqueId === id)?.[0]

/** The part of a window that says which entity was opened. */
export function openedEntity ({ entities }: ClientState, id: bigint): { entityId?: bigint } {
  const entityId = withUniqueId(entities, id)
  return entityId === undefined ? {} : { entityId }
}
