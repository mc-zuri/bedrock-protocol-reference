# How it works

The server sends the columns around the player, and then every change of a block. This page is about the order of the packets
and what is in them; [versions.md](versions.md) has what changed when.

## Runtime ids

A block with its states, such as `oak_log[pillar_axis=y]`, is a number on the wire: its **runtime id**. `start_game` says with
`block_network_ids_are_hashes` which one: the number of the state in the list of the version, or a hash of its name and states.
Everything below uses the same kind.

A place has two layers: the block, and the water that it is in.

## Columns

1. `network_chunk_publisher_update` says where the middle is, and how far from it the client keeps columns. The ones outside
   go, and the server sends them again when the player comes back.
2. `level_chunk` is one column, 16 by 16 blocks. Before 1.18 it has all sections (16 blocks high, from 0), as many as
   `sub_chunk_count` says. The ones over them are air.
3. From 1.18 the world begins at -64, section -4, and `level_chunk` only has the biomes. `sub_chunk_count` is -1 when the client has to
   ask for all sections, and -2 when `highest_subchunk_count` says up to which one. 1.26.40 has only that field, which may be missing.
4. The client asks with `subchunk_request`, and `subchunk` has the sections. 1.18.0 has one in a packet, later versions a list, by
   how far each is from an `origin`. A section of only air has the result `success_all_air` and no data.

`change_dimension` ends all of it. The nether has 8 sections and the end 16, both from 0.

## The cache

A client that has said `client_cache_status` `enabled` gets hashes instead of data:

1. `level_chunk` and `subchunk` have the hash of each **blob**.
2. The client answers with `client_cache_blob_status`: which it is `missing`, and which it has.
3. `client_cache_miss_response` has the missing ones. Until then the column waits.

The server does not send a blob that the client has. The vanilla client keeps them between sessions, so a recording of it
has hashes whose blobs are in no packet. bedrock-protocol does not enable the cache by itself.

Before 1.18 a blob has a section as the world saves it, with the names of the blocks. From 1.18 it has runtime ids.

## Changes

| | |
| --- | --- |
| `update_block` | One block |
| `update_subchunk_blocks` | Many blocks of one section, from 1.17.30. `x`, `y`, `z` are the lowest corner of the section in blocks, and every block in it is in that section |
| `update_block_synced` | A block that becomes an entity, or an entity that becomes a block: sand that falls. `entity_unique_id` is the one of `add_entity` |
| `block_entity_data` | What a block has besides its states, as NBT: the text of a sign, the items of a campfire |
| `block_event` | `change_state` of a chest: how many players look into it. It is open while that is not 0 |
| `level_event` | `block_start_break`, `block_break_speed` and `block_stop_break`: the cracks. The data is 65535 divided by the ticks that it takes |

- The id of an entity is signed in `add_entity`, and unsigned in `update_block_synced` and `update_subchunk_blocks`: -5 there
  is 18446744073709551611 here.
- `transition_type` is `create` when the block becomes an entity, and `destroy` when the entity lands.
- The y of a block position is unsigned before 1.26.10: one under 0 is written with 5 bytes, and reads as a large number unless
  it is taken as 32 bits with a sign.

## Digging

`start_game` says with `server_authoritative_block_breaking` who breaks a block: the server, or the client. Real servers leave it to the
client up to 1.20.80, and do it themselves from 1.21.0. The client says what it does in `block_action` of `player_auth_input`:

| | The server breaks | The client breaks |
| --- | --- | --- |
| Start | `start_break` | `start_break`, `crack_break` |
| In each tick | | `crack_break` |
| End | `continue_break`, `predict_break` | `stop_break`, `crack_break`, and a `transaction` with `break_block` |
| All at once, in creative | `start_break`, `predict_break` | `start_break`, `stop_break`, `crack_break`, and the `transaction` |
| Let go | `abort_break` | `abort_break` |

1.16.201 has no `block_action`: there each one is a `player_action`, with `continue_break` for `crack_break`, and the transaction is an
`inventory_transaction`.

The server answers the start with `level_event` `block_start_break`: 65535 divided by its data is how many ticks the block takes with
the item in the hand. Then `update_block` says that the block is air.

The game mode decides whether it is all at once. `player_gamemode` of `start_game` can be `fallback`, which is the world's
`world_gamemode`. A command that changes the mode comes as `update_player_game_type`, with the unique id of the player.

## Placing

A block is placed by a click on another one, `inventory_transaction` with `click_block`: the block that is clicked, its runtime id,
the face, and the item in the hand. The new block is next to that face, or in the place of the clicked block when that gives way,
such as grass. The server says so with `update_block`. When it refuses, it sends `update_block` with what is there.
