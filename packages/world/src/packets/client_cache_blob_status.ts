import type { PacketsOut } from '@bedrock-reference/core'
import type { State } from '../state.ts'

/** Which of the blobs that the server has named the client has; it then sends the others. */
export function clientCacheBlobStatus ({ unanswered, blobs }: Pick<State, 'unanswered' | 'blobs'>): PacketsOut['client_cache_blob_status'] {
  const all = [...new Set(unanswered)]
  const [have, missing] = [all.filter(hash => blobs.has(String(hash))), all.filter(hash => !blobs.has(String(hash)))]
  return { misses: missing.length, haves: have.length, missing, have }
}
