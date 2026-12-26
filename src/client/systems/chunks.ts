import type { Client } from '../client.ts'
import { clientCacheBlobStatus } from '../../protocol/codecs/client_cache_blob_status.ts'
import { subchunkRequests } from '../../protocol/codecs/subchunk_request.ts'

/** Asks for the sections of new columns, and says which blobs the client has. */
export function askForChunks (client: Client): void {
  const { world, globals } = client.state
  if (world.unanswered.length) client.send('client_cache_blob_status', clientCacheBlobStatus(world))
  world.unanswered = []
  for (const wanted of world.wanted.splice(0)) for (const request of subchunkRequests(wanted, globals.version)) client.send('subchunk_request', request)
}
