import { readColumn, readSection } from '../columns.ts'
import type { Handler } from './handler.ts'
import { hashOf, makeChanges } from '../world.ts'

/** The blobs that the client did not have, for the columns and sections that wait for them. */
export const clientCacheMissResponse: Handler<'client_cache_miss_response'> = ({ world }, { blobs }) => {
  for (const { hash, payload } of blobs) world.blobs.set(String(hashOf(hash)), payload)
  for (const waiting of world.waiting.splice(0)) {
    if (waiting.kind === 'column') readColumn(waiting, world)
    else readSection(waiting, world)
  }
  makeChanges(world)
}
