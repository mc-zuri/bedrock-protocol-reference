// One file for each packet that changes the state.
import type { PacketIn, PacketsIn } from '@bedrock-reference/core'
import type { Context, State } from '../state.ts'
import { blockEntityData } from './block_entity_data.ts'
import { blockEvent } from './block_event.ts'
import { changeDimension } from './change_dimension.ts'
import { clientCacheMissResponse } from './client_cache_miss_response.ts'
import type { Handler } from './handler.ts'
import { levelChunk } from './level_chunk.ts'
import { levelEvent } from './level_event.ts'
import { networkChunkPublisherUpdate } from './network_chunk_publisher_update.ts'
import { startGame } from './start_game.ts'
import { subchunk } from './subchunk.ts'
import { updateBlock } from './update_block.ts'
import { updateBlockSynced } from './update_block_synced.ts'
import { updateSubchunkBlocks } from './update_subchunk_blocks.ts'

export type { Handler }

export const handlers: { [Name in keyof PacketsIn]?: Handler<Name> } = {
  block_entity_data: blockEntityData,
  block_event: blockEvent,
  change_dimension: changeDimension,
  client_cache_miss_response: clientCacheMissResponse,
  level_chunk: levelChunk,
  level_event: levelEvent,
  network_chunk_publisher_update: networkChunkPublisherUpdate,
  start_game: startGame,
  subchunk,
  update_block: updateBlock,
  update_block_synced: updateBlockSynced,
  update_subchunk_blocks: updateSubchunkBlocks
}

/** Takes a packet of the server into the state. Packets without a handler change nothing. */
export async function handlePacket<Name extends keyof PacketsIn> ({ name, params }: PacketIn<Name>, state: State, context: Context): Promise<void> {
  const handler: Handler<Name> | undefined = handlers[name]
  await handler?.(params, state, context)
}
