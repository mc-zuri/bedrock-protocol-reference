// What docs/versions.md is made of (npm run docs).
import { schemaOf } from '@bedrock-reference/core'
import type { DocsConfig } from '../../../scripts/docs.ts'

const facts = (version: string): Record<string, string> => {
  const { protocol, types } = schemaOf(version)
  const sections = protocol >= 475 // 1.17.40 has the packets, but its server does not use them
  return {
    'Sections of a column': !sections ? 'in `level_chunk`' : version === '1.18.0' ? 'the client asks for each by itself' : 'the client asks for a list around a place',
    'Blobs of a column in the cache': !sections ? 'one for each section, as the world saves it, and one with the biomes' : 'one with the biomes; each section has its own in `subchunk`',
    'Many blocks at once': types['packet_update_subchunk_blocks'] === undefined ? '`update_block` for each' : '`update_subchunk_blocks` for each section',
    'The y of a block position': protocol >= 944 ? 'signed (zigzag)' : 'unsigned: one under 0 has 5 bytes'
  }
}

export const config: DocsConfig = {
  packets: ['level_chunk', 'subchunk_request', 'subchunk', 'client_cache_status', 'client_cache_blob_status', 'client_cache_miss_response', 'network_chunk_publisher_update', 'change_dimension', 'dimension_data',
    'update_block', 'update_block_synced', 'update_subchunk_blocks', 'block_entity_data', 'block_event', 'level_event', 'player_action', 'player_auth_input', 'block_pick_request',
    'lectern_update', 'open_sign', 'anvil_damage', 'structure_block_update', 'structure_template_data_export_request', 'structure_template_data_export_response', 'command_block_update', 'jigsaw_structure_data',
    'biome_definition_list', 'compressed_biome_definitions', 'ticking_areas_load_status', 'set_spawn_position'],
  // of inventories: see the inventory package
  skip: ['ItemStackRequest', 'TransactionUseItem', 'Item', 'ItemLegacy', 'ItemNew'],
  facts
}
