import type { PacketsOut } from '../packets.ts'

export interface BlobStatusInput {
  readonly unanswered: readonly bigint[]
  readonly blobs: ReadonlyMap<string, Buffer>
}

/** Which of the blobs that the server has named the client has; it then sends the others. */
export function clientCacheBlobStatus ({ unanswered, blobs }: BlobStatusInput): PacketsOut['client_cache_blob_status'] {
  const all = [...new Set(unanswered)]
  const [have, missing] = [all.filter(hash => blobs.has(String(hash))), all.filter(hash => !blobs.has(String(hash)))]
  return { misses: missing.length, haves: have.length, missing, have }
}
