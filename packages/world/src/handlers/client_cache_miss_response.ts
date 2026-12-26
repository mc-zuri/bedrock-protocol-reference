import { readColumn, readSection } from '../columns.ts'
import { hashOf } from '../state.ts'
import type { Handler } from './handler.ts'

/** The blobs that the client did not have, for the columns and sections that wait for them. */
export const clientCacheMissResponse: Handler<'client_cache_miss_response'> = async ({ blobs }, state, context) => {
  for (const { hash, payload } of blobs) state.blobs.set(String(hashOf(hash)), payload)
  for (const waiting of state.waiting.splice(0)) await (waiting.kind === 'column' ? readColumn(waiting, state, context) : readSection(waiting, state, context))
}
