# What differs between the versions

Made by `npm run docs` from the schemas in `deps/minecraft-data`: do not edit it. It covers 54 versions, 1.16.201 to 1.26.70.

## What the code does

| | Versions | |
| --- | --- | --- |
| Sections of a column | 1.16.201 to 1.17.40 | in `level_chunk` |
|  | 1.18.0 | the client asks for each by itself |
|  | 1.18.11 and later | the client asks for a list around a place |
| Blobs of a column in the cache | 1.16.201 to 1.17.40 | one for each section, as the world saves it, and one with the biomes |
|  | 1.18.0 and later | one with the biomes; each section has its own in `subchunk` |
| Many blocks at once | 1.16.201 to 1.17.10 | `update_block` for each |
|  | 1.17.30 and later | `update_subchunk_blocks` for each section |
| The y of a block position | 1.16.201 to 1.26.0 | unsigned: one under 0 has 5 bytes |
|  | 1.26.10 and later | signed (zigzag) |

## Packets and types

Each table has the versions that change something; the ones between them are like the one before. `a[]` is every element of
the list `a`, `(type x)` is there only when `type` is `x`, and `?` may be missing. Some changes are of the wire, and some only
of the names that minecraft-data uses.

### Packet level_chunk

| From | What changes |
| --- | --- |
| 1.18.11 | new: `highest_subchunk_count (sub_chunk_count 4294967294, -2)` lu16 |
| 1.20.61 | new: `dimension` zigzag32 |
| 1.26.40 | new: `highest_subchunk_count?` zigzag32; `blobs[]` lu64<br>gone: `highest_subchunk_count (sub_chunk_count 4294967294, -2)`, `blobs (cache_enabled true).hashes[]` |
| 1.26.60 | new: `client_biome_update` bool |

### Packet subchunk_request

| From | What changes |
| --- | --- |
| 1.17.40 | new |
| 1.18.11 | new: `origin` vec3i; `requests[]` list, its length is lu32; `requests[].dx` i8; `requests[].dy` i8; `requests[].dz` i8<br>gone: `x`, `y`, `z` |
| 1.26.30 | gone: `requests[].dx`, `requests[].dy`, `requests[].dz`<br>`requests[]`: list, its length is lu32 → vec3i8<br>`origin`: vec3i → vec3li<br>the fields have another order |

### Packet subchunk

| From | What changes |
| --- | --- |
| 1.17.40 | new |
| 1.18.0 | new: `cache_enabled` bool; `blob_id (cache_enabled true)` lu64 |
| 1.18.11 | new: `origin` vec3i; `entries (cache_enabled true)` SubChunkEntryWithCaching; `entries (cache_enabled false)` SubChunkEntryWithoutCaching<br>gone: `x`, `y`, `z`, `data`, `request_result`, `heightmap_type`, `heightmap (heightmap_type has_data)`, `blob_id (cache_enabled true)`<br>the fields have another order |
| 1.26.40 | new: `entries` SubChunkEntry<br>gone: `entries (cache_enabled true, false)`<br>`origin`: vec3i → vec3li |

### Packet client_cache_blob_status

| From | What changes |
| --- | --- |
| 1.26.30 | gone: `misses`, `haves` |

### Packet network_chunk_publisher_update

| From | What changes |
| --- | --- |
| 1.19.20 | new: `saved_chunks[]` list, its length is lu32; `saved_chunks[].x` zigzag32; `saved_chunks[].z` zigzag32 |

### Packet change_dimension

| From | What changes |
| --- | --- |
| 1.21.20 | new: `loading_screen_id?` lu32 |

### Packet dimension_data

| From | What changes |
| --- | --- |
| 1.18.30 | new |
| 1.26.20 | new: `definitions[].dimension_type` zigzag32 |
| 1.26.40 | new: `definitions[].pack_id` uuid |
| 1.26.51 | new: `definitions[].min_y` zigzag32; `definitions[].height_range` zigzag32; `definitions[].default_biome` string<br>gone: `definitions[].max_height`, `definitions[].min_height` |
| 1.26.60 | new: `definitions[].cloud_height` varint; `definitions[].render_clouds` bool |

### Packet update_block

| From | What changes |
| --- | --- |
| 1.16.210 | new: `position` BlockCoordinates; `flags` UpdateBlockFlags; `layer` varint<br>gone: `coordinates`, `block_priority`, `storage` |

### Packet update_block_synced

| From | What changes |
| --- | --- |
| 1.16.210 | new: `position` BlockCoordinates; `flags` UpdateBlockFlags; `layer` varint<br>gone: `coordinates`, `block_priority`, `data_layer_id` |

### Packet update_subchunk_blocks

| From | What changes |
| --- | --- |
| 1.17.30 | new |
| 1.26.10 | `y`: varint → zigzag32 |

### Packet level_event

| From | What changes |
| --- | --- |
| 1.16.220 | `event` can also be `pointed_dripstone_land`, `dye_used`, `ink_sack_used`, `particle_crop_growth`, `particle_guardian_curse`, `particle_death_smoke`, `particle_dragon_egg_teleport`, `particle_crop_eaten`, `particle_critical`, `particle_bubble`, `particle_evaporate`, `particle_destroy_armor_stand` and 16 more<br>`event` can no longer be `guardian_curse` |
| 1.17.10 | `event` can also be `add_particle_bubble`, `add_particle_bubble_manual`, `add_particle_critical`, `add_particle_block_force_field`, `add_particle_smoke`, `add_particle_explode`, `add_particle_evaporation`, `add_particle_flame`, `add_particle_candle_flame`, `add_particle_lava`, `add_particle_large_smoke`, `add_particle_redstone` and 68 more |
| 1.17.40 | `event` can also be `particle_turtle_egg`, `particle_sculk_shriek`, `sculk_catalyst_bloom` |
| 1.18.0 | `event` can also be `sleeping_players` |
| 1.18.30 | `event` can also be `sculk_charge`, `sculk_charge_pop` |
| 1.19.1 | `event` can also be `sonic_explosion` |
| 1.19.80 | `event` can also be `particle_punch_block_down`, `particle_punch_block_up`, `particle_punch_block_north`, `particle_punch_block_south`, `particle_punch_block_west`, `particle_punch_block_east` |
| 1.20.50 | `event` can also be `dust_plume`, `particle_shoot_white_smoke` |
| 1.20.61 | `event` can also be `particle_wind_explosion`, `particle_trial_spawner_detection`, `particle_trial_spawner_spawning`, `particle_trial_spawner_ejecting`, `jump_prevented` |
| 1.20.71 | `event` can also be `particle_breeze_wind_explosion`, `animation_vault_activate`, `animation_vault_deactivate`, `animation_vault_eject_item`<br>`event` has other numbers for `particle_wind_explosion` (3610 → 3614) |
| 1.20.80 | `event` can also be `particle_wolf_armor_break` |
| 1.21.0 | `event` can also be `animation_spawn_cobweb` |
| 1.21.50 | `event` can also be `add_particle_smash_attack_ground_dust`, `add_particle_creaking_heart_trail` |
| 1.21.111 | `event` can also be `ominous_item_spawner`, `creaking_crumble`, `pale_oak_leaves`, `eyeblossom_open`, `eyeblossom_close`, `green_flame` |
| 1.26.60 | `event` can also be `add_particle_ice_ball_break` |

### Packet player_action

| From | What changes |
| --- | --- |
| 1.16.210 | `runtime_entity_id`: varint → varint64<br>`action`: zigzag32, a name → Action |
| 1.19.1 | new: `result_position` BlockCoordinates |

### Packet player_auth_input

| From | What changes |
| --- | --- |
| 1.16.210 | new: `transaction (input_data.item_interact true).legacy` TransactionLegacy; `transaction (input_data.item_interact true).actions` TransactionActions; `transaction (input_data.item_interact true).data` TransactionUseItem; `item_stack_request (input_data.item_stack_request true)` ItemStackRequest; `block_action (input_data.block_action true)[]` list, its length is zigzag32; `block_action (input_data.block_action true)[].action` Action; `block_action (input_data.block_action true)[] (action start_break).position` vec3i; `block_action (input_data.block_action true)[] (action start_break).face` zigzag32; `block_action (input_data.block_action true)[] (action abort_break).position` vec3i; `block_action (input_data.block_action true)[] (action abort_break).face` zigzag32; `block_action (input_data.block_action true)[] (action crack_break).position` vec3i; `block_action (input_data.block_action true)[] (action crack_break).face` zigzag32; `block_action (input_data.block_action true)[] (action predict_break).position` vec3i; `block_action (input_data.block_action true)[] (action predict_break).face` zigzag32 and 2 more |
| 1.19.1 | new: `interaction_model` zigzag32, a name |
| 1.19.70 | new: `analogue_move_vector` vec2f |
| 1.20.61 | new: `predicted_vehicle (input_data.client_predicted_vehicle true)` zigzag64 |
| 1.20.71 | new: `(input_data.client_predicted_vehicle true).vehicle_rotation` vec2f; `(input_data.client_predicted_vehicle true).predicted_vehicle` zigzag64<br>gone: `predicted_vehicle (input_data.client_predicted_vehicle true)` |
| 1.21.42 | new: `interact_rotation` vec2f; `camera_orientation` vec3f<br>gone: `gaze_direction (play_mode reality)` |
| 1.21.50 | new: `raw_move_vector` vec2f |
| 1.26.30 | `transaction (input_data.item_interact true).legacy`: TransactionLegacy → TransactionLegacyAuthInput<br>`transaction (input_data.item_interact true).actions`: TransactionActions → TransactionActionsAuthInput<br>`transaction (input_data.item_interact true).data`: TransactionUseItem → TransactionUseItemAuthInput |
| 1.26.40 | new: `input_data?` optional; `input_data?[]` InputData; `transaction_presence` bool; `transaction?` optional; `transaction?.legacy` TransactionLegacy; `transaction?.actions_presence` bool; `transaction?.actions?` TransactionActions; `transaction?.data` TransactionUseItem; `item_stack_request_presence` bool; `item_stack_request?` ItemStackRequest; `block_action_presence` bool; `block_action?` optional; `block_action?[]` list, its length is varint; `block_action?[].action` Action and 6 more<br>gone: `input_data`, `transaction (input_data.item_interact true).legacy`, `transaction (input_data.item_interact true).actions`, `transaction (input_data.item_interact true).data`, `item_stack_request (input_data.item_stack_request true)`, `block_action (input_data.block_action true)[]`, `block_action (input_data.block_action true)[].action`, `block_action (input_data.block_action true)[] (action start_break).position`, `block_action (input_data.block_action true)[] (action start_break).face`, `block_action (input_data.block_action true)[] (action abort_break).position`, `block_action (input_data.block_action true)[] (action abort_break).face`, `block_action (input_data.block_action true)[] (action crack_break).position` and 7 more |
| 1.26.51 | new: `input_data[]` InputData; `transaction?.actions` TransactionActions<br>gone: `input_data?`, `input_data?[]`, `transaction_presence`, `transaction?.actions_presence`, `transaction?.actions?`, `item_stack_request_presence`, `block_action_presence`, `vehicle_rotation_presence`, `predicted_vehicle_presence` |
| 1.26.70 | `input_mode` can also be `game_pad_and_mouse` |

### Packet lectern_update

| From | What changes |
| --- | --- |
| 1.20.71 | gone: `drop_book` |

### Packet open_sign

| From | What changes |
| --- | --- |
| 1.19.80 | new |

### Packet anvil_damage

| From | What changes |
| --- | --- |
| 1.26.40 | gone: `damage` |

### Packet structure_block_update

| From | What changes |
| --- | --- |
| 1.19.30 | new: `water_logged` bool |
| 1.21.60 | new: `filtered_structure_name` string |
| 1.26.40 | new: `filtered_structure_name?` string<br>gone: `filtered_structure_name`<br>`redstone_save_mode`: zigzag32 → u8 |
| 1.26.70 | new: `keep_structure_void` bool |

### Packet structure_template_data_export_request

| From | What changes |
| --- | --- |
| 1.19.50 | `request_type` can also be `import_from_save` |
| 1.21.100 | `request_type` can no longer be `import_from_save` |

### Packet structure_template_data_export_response

| From | What changes |
| --- | --- |
| 1.19.50 | `response_type` can also be `import` |
| 1.21.100 | `response_type` can no longer be `import` |

### Packet command_block_update

| From | What changes |
| --- | --- |
| 1.21.60 | new: `filtered_name` string |
| 1.26.70 | new: `last_output_is_raw_message` bool |

### Packet jigsaw_structure_data

| From | What changes |
| --- | --- |
| 1.21.20 | new |

### Packet biome_definition_list

| From | What changes |
| --- | --- |
| 1.21.80 | new: `biome_definitions[]` BiomeDefinition; `string_list[]` string<br>gone: `nbt` |

### Packet compressed_biome_definitions

| From | What changes |
| --- | --- |
| 1.19.80 | new |

### Packet ticking_areas_load_status

| From | What changes |
| --- | --- |
| 1.18.30 | new |

### SubChunkEntryWithCaching

| From | What changes |
| --- | --- |
| 1.18.11 | new |
| 1.21.90 | new: `[].render_heightmap_type` HeightMapDataType; `[].render_heightmap (render_heightmap_type has_data)` buffer<br>`[].heightmap_type`: u8, a name → HeightMapDataType |
| 1.26.40 | gone |

### SubChunkEntryWithoutCaching

| From | What changes |
| --- | --- |
| 1.18.11 | new |
| 1.21.90 | new: `[].render_heightmap_type` HeightMapDataType; `[].render_heightmap (render_heightmap_type has_data)` buffer<br>`[].heightmap_type`: u8, a name → HeightMapDataType |
| 1.26.40 | gone |

### SubChunkEntry

| From | What changes |
| --- | --- |
| 1.26.40 | new |
| 1.26.51 | `[].heightmap?`: buffer → HeightMap<br>`[].render_heightmap?`: buffer → HeightMap |

### BlockCoordinates

| From | What changes |
| --- | --- |
| 1.26.10 | `y`: varint → zigzag32 |

### UpdateBlockFlags

| From | What changes |
| --- | --- |
| 1.16.210 | new |

### BlockUpdate

| From | What changes |
| --- | --- |
| 1.17.30 | new |

### Action

| From | What changes |
| --- | --- |
| 1.16.210 | new |
| 1.19.1 | `the value` can also be `start_item_use_on`, `stop_item_use_on` |
| 1.19.60 | `the value` can also be `handled_teleport` |
| 1.20.10 | `the value` can also be `missed_swing`, `start_crawling`, `stop_crawling` |
| 1.20.30 | `the value` can also be `start_flying`, `stop_flying` |
| 1.20.40 | `the value` can also be `received_server_data` |
| 1.21.42 | `the value` can also be `start_using_item` |
| 1.26.40 | `the value` can also be `internal_update` |
| 1.26.70 | `the value` can also be `swap_offhand`<br>`the value` can no longer be `internal_update` |

### InputFlag

| From | What changes |
| --- | --- |
| 1.16.210 | `the value`: varint, flags → varint64, flags |
| 1.17.10 | `the value` can also be `ascend_block`, `descend_block`<br>`the value` can no longer be `ascend_scaffolding`, `descend_scaffolding` |
| 1.19.60 | `the value` can also be `handled_teleport` |
| 1.19.70 | `the value` can also be `emoting` |
| 1.20.10 | `the value` can also be `missed_swing`, `start_crawling`, `stop_crawling` |
| 1.20.30 | `the value` can also be `start_flying`, `stop_flying` |
| 1.20.40 | `the value` can also be `received_server_data` |
| 1.20.61 | `the value` can also be `client_predicted_vehicle` |
| 1.20.71 | `the value` can also be `paddling_left`, `paddling_right` |
| 1.21.0 | `the value` can also be `block_breaking_delay_enabled` |
| 1.21.30 | `the value` can also be `horizontal_collision`, `vertical_collision`, `down_left`, `down_right` |
| 1.21.42 | `the value` can also be `start_using_item`, `camera_relative_movement_enabled`, `rot_controlled_by_move_direction`, `start_spin_attack`, `stop_spin_attack` |
| 1.21.50 | `the value`: varint64, flags → varint128, flags<br>`the value` can also be `hotbar_only_touch`, `jump_released_raw`, `jump_pressed_raw`, `jump_current_raw`, `sneak_released_raw`, `sneak_pressed_raw`, `sneak_current_raw` |
| 1.26.40 | gone |

### TransactionLegacy

| From | What changes |
| --- | --- |
| 1.16.210 | new |
| 1.26.30 | new: `legacy_transactions?` optional; `legacy_transactions?[]` list, its length is varint; `legacy_transactions?[].container_id` u8; `legacy_transactions?[].changed_slots[]` list, its length is varint; `legacy_transactions?[].changed_slots[].slot_id` u8<br>gone: `legacy_transactions (legacy_request_id other)[]`, `legacy_transactions (legacy_request_id other)[].container_id`, `legacy_transactions (legacy_request_id other)[].changed_slots[]`, `legacy_transactions (legacy_request_id other)[].changed_slots[].slot_id` |

### TransactionActions

| From | What changes |
| --- | --- |
| 1.16.210 | new |
| 1.16.220 | new: `[]` list, its length is varint; `[].source_type` varint, a name; `[] (source_type container).inventory_id` WindowIDZigzag32; `[] (source_type craft, craft_slot).action` varint; `[] (source_type world_interaction).flags` varint; `[].slot` varint; `[].old_item` Item; `[].new_item` Item<br>gone: `network_ids`, `actions[]`, `actions[].source_type`, `actions[] (source_type container).inventory_id`, `actions[] (source_type craft, craft_slot).action`, `actions[] (source_type world_interaction).flags`, `actions[].slot`, `actions[].old_item`, `actions[].new_item`, `actions[].new_item_stack_id (network_ids true)` |
| 1.26.30 | new: `[].container_presence` bool; `[].window_id?` i8; `[].flag_presence` bool; `[].flags?` varint<br>gone: `[] (source_type container).inventory_id`, `[] (source_type craft, craft_slot).action`, `[] (source_type world_interaction).flags`<br>`[].old_item`: Item → ItemV4<br>`[].new_item`: Item → ItemV4 |
| 1.26.51 | gone: `[].container_presence`, `[].flag_presence` |

### TransactionLegacyAuthInput

| From | What changes |
| --- | --- |
| 1.26.30 | new |
| 1.26.40 | gone |

### TransactionActionsAuthInput

| From | What changes |
| --- | --- |
| 1.26.30 | new |
| 1.26.40 | gone |

### TransactionUseItemAuthInput

| From | What changes |
| --- | --- |
| 1.26.30 | new |
| 1.26.40 | gone |

### InputData

| From | What changes |
| --- | --- |
| 1.26.40 | new |
| 1.26.70 | `the value` can also be `swap_offhand`<br>`the value` can no longer be `internal_update` |

### StructureBlockSettings

| From | What changes |
| --- | --- |
| 1.17.0 | new: `animation_mode` u8, a name; `animation_duration` lf32<br>`rotation`: u8 → u8, a name<br>`mirror`: u8 → u8, a name |
| 1.18.30 | new: `non_ticking_players_and_ticking_areas` bool |

### BiomeDefinition

| From | What changes |
| --- | --- |
| 1.21.80 | new |
| 1.21.100 | new: `biome_id` lu16<br>gone: `biome_id?` |
| 1.21.111 | new: `snow_foliage` lf32<br>gone: `red_spore_density`, `blue_spore_density`, `ash_density`, `white_ash_density` |

### HeightMapDataType

| From | What changes |
| --- | --- |
| 1.21.90 | new |

### HeightMap

| From | What changes |
| --- | --- |
| 1.26.51 | new |

### WindowIDZigzag32

| From | What changes |
| --- | --- |
| 1.16.220 | new |
| 1.21.100 | `the value` can also be `registry` |

### ItemV4

| From | What changes |
| --- | --- |
| 1.26.20 | new |
| 1.26.40 | `stack_id (has_stack_id true)`: ItemV4NetIdVariant → zigzag32 |

### BiomeChunkGeneration

| From | What changes |
| --- | --- |
| 1.21.80 | new |
| 1.21.111 | new: `has_default_overworld_surface` bool |
| 1.21.120 | new: `replacements_data?` optional; `replacements_data?[]` BiomeReplacementData |
| 1.26.0 | new: `has_village_type` bool; `village_type (has_village_type true)` u8 |
| 1.26.20 | new: `surface_builder_data?` BiomeSurfaceBuilder; `sub_surface_builder_data?` BiomeSurfaceBuilder<br>gone: `surface_materials?`, `has_default_overworld_surface`, `has_swamp_surface`, `has_frozen_ocean_surface`, `has_end_surface`, `mesa_surface?`, `capped_surface?` |

### ItemV4NetIdVariant

| From | What changes |
| --- | --- |
| 1.26.20 | new |
| 1.26.40 | gone |

### ItemExtraDataWithBlockingTick

| From | What changes |
| --- | --- |
| 1.16.220 | new |

### ItemExtraDataWithoutBlockingTick

| From | What changes |
| --- | --- |
| 1.16.220 | new |

### BiomeClimate

| From | What changes |
| --- | --- |
| 1.21.80 | new |
| 1.21.111 | gone: `red_spore_density`, `blue_spore_density`, `ash_density`, `white_ash_density` |

### BiomeConsolidatedFeature

| From | What changes |
| --- | --- |
| 1.21.80 | new |

### BiomeMountainParameters

| From | What changes |
| --- | --- |
| 1.21.80 | new |

### BiomeElementData

| From | What changes |
| --- | --- |
| 1.21.80 | new |

### BiomeSurfaceMaterial

| From | What changes |
| --- | --- |
| 1.21.80 | new |

### BiomeMesaSurface

| From | What changes |
| --- | --- |
| 1.21.80 | new |

### BiomeCappedSurface

| From | What changes |
| --- | --- |
| 1.21.80 | new |

### BiomeOverworldRules

| From | What changes |
| --- | --- |
| 1.21.80 | new |

### BiomeMultiNoiseRules

| From | What changes |
| --- | --- |
| 1.21.80 | new |

### BiomeConditionalTransformation

| From | What changes |
| --- | --- |
| 1.21.80 | new |

### BiomeReplacementData

| From | What changes |
| --- | --- |
| 1.21.120 | new |

### BiomeSurfaceBuilder

| From | What changes |
| --- | --- |
| 1.26.20 | new |

### ShortString

| From | What changes |
| --- | --- |
| 1.16.220 | new |

### BiomeScatterParameter

| From | What changes |
| --- | --- |
| 1.21.80 | new |

### BiomeWeight

| From | What changes |
| --- | --- |
| 1.21.80 | new |

### BiomeTemperatureWeight

| From | What changes |
| --- | --- |
| 1.21.80 | new |

### BiomeNoiseGradientSurface

| From | What changes |
| --- | --- |
| 1.26.20 | new |
| 1.26.30 | `gradient_blocks[]`: lu32 → BiomeNoiseBlockSpecifier |

### BiomeCoordinate

| From | What changes |
| --- | --- |
| 1.21.80 | new |

### BiomeNoiseBlockSpecifier

| From | What changes |
| --- | --- |
| 1.26.30 | new |

Without a change since 1.16.201, or since they are there: Packet client_cache_status, Packet client_cache_miss_response, Packet block_entity_data, Packet block_event, Packet block_pick_request, Packet set_spawn_position, ByteArray, Blob.
