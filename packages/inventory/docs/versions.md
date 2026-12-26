# What differs between the versions

Made by `npm run docs` from the schemas in `deps/minecraft-data`: do not edit it. It covers 54 versions, 1.16.201 to 1.26.70.

## What the code does

| | Versions | |
| --- | --- | --- |
| Containers in a request | 1.16.201 | a number |
|  | 1.16.210 to 1.21.2 | a name |
|  | 1.21.20 | a name and the id of a bundle, which is always there |
|  | 1.21.30 and later | a name, and the id of a bundle when it is one |
| Items that a craft makes | 1.16.201 to 1.16.210 | network id, and count and metadata in one number |
|  | 1.16.220 to 1.26.30 | network id, count, metadata, block and extra data |
|  | 1.26.40 and later | a descriptor: the name, or a tag or molang |
| Ingredients of craft_recipe_auto | 1.16.201 to 1.19.30 | not sent |
|  | 1.19.40 to 1.26.30 | by network id |
|  | 1.26.40 and later | by name; a tag has the metadata of the item that is used |
| Crafting many at once | 1.16.201 to 1.17.0 | the recipe book only, and only `results_deprecated` says how many |
|  | 1.17.10 to 1.21.2 | the recipe book only |
|  | 1.21.20 and later | `times_crafted` in the action |
| Anvil | 1.16.201 to 1.19.40 | always says the name that is shown, changed or not |
|  | 1.19.50 and later | says the name when it is changed |
| Grindstone | 1.16.201 to 1.17.30 | `non_implemented`, and the result |
|  | 1.17.40 to 1.19.80 | `craft_grindstone_request`; its recipe is about the second item when there is one |
|  | 1.20.0 and later | `craft_grindstone_request`; its recipe is about the first item |
| Loom | 1.16.201 to 1.17.30 | `non_implemented`, and the result |
|  | 1.17.40 and later | `craft_loom_request` with the pattern |
| Smithing table | 1.16.201 to 1.18.0 | `non_implemented`: the client knows the recipes itself |
|  | 1.18.11 to 1.19.70 | `craft_recipe`; uses the material before the item |
|  | 1.19.80 and later | `craft_recipe`; uses the template, the item and the material |
| Click on a block | 1.16.201 to 1.18.30 | `inventory_transaction`, and `player_action` `interact_block`: without it only chests, shulker boxes and crafting tables open |
|  | 1.19.1 and later | `inventory_transaction` |
| inventory_transaction | 1.16.201 | its own form: `network_ids`, then the actions |
|  | 1.16.210 | `network_ids` with the actions |
|  | 1.16.220 and later | a list of actions |
| Buttons of player_auth_input | 1.16.201 to 1.26.30 | a flag for each |
|  | 1.26.40 and later | a list of the ones that are pressed |
| After the spawn | 1.16.201 to 1.21.2 | nothing more |
|  | 1.21.20 and later | `serverbound_loading_screen` 1 and 2: the server refuses requests before it |

## Packets and types

Each table has the versions that change something; the ones between them are like the one before. `a[]` is every element of
the list `a`, `(type x)` is there only when `type` is `x`, and `?` may be missing. Some changes are of the wire, and some only
of the names that minecraft-data uses.

### Packet item_stack_request

| From | What changes |
| --- | --- |
| 1.16.210 | new: `requests[]` ItemStackRequest<br>gone: `requests` |

### Packet inventory_content

| From | What changes |
| --- | --- |
| 1.16.210 | new: `window_id` WindowIDVarint<br>gone: `inventory_id` |
| 1.21.20 | new: `dynamic_window_id` varint |
| 1.21.30 | new: `container` FullContainerName; `dynamic_container_size` varint<br>gone: `dynamic_window_id` |
| 1.21.42 | new: `storage_item` Item<br>gone: `dynamic_container_size` |
| 1.26.30 | `input`: ItemStacks → ItemV4s<br>`storage_item`: Item → ItemV4 |

### Packet inventory_slot

| From | What changes |
| --- | --- |
| 1.16.220 | `item`: ItemStack → Item |
| 1.21.20 | new: `dynamic_window_id` varint |
| 1.21.30 | new: `container` FullContainerName; `dynamic_container_size` varint<br>gone: `dynamic_window_id` |
| 1.21.42 | new: `storage_item` Item<br>gone: `dynamic_container_size` |
| 1.26.20 | new: `container?` FullContainerName; `storage_item?` ItemV4<br>gone: `container`, `storage_item`<br>`item`: Item → ItemV4 |

### Packet container_close

| From | What changes |
| --- | --- |
| 1.21.0 | new: `window_type` WindowType |

### Packet crafting_data

| From | What changes |
| --- | --- |
| 1.17.30 | new: `material_reducers[]` MaterialReducer; `clear_recipes` bool<br>gone: `is_clean` |
| 1.18.0 | the fields have another order |
| 1.26.40 | new: `shaped_recipes[]` ShapedRecipe; `shapeless_recipes[]` ShapelessRecipe; `multi_recipes[]` MultiRecipe; `shulker_box_recipes[]` ShapelessRecipe; `shapeless_chemistry_recipes[]` ShapelessRecipe; `shaped_chemistry_recipes[]` ShapedRecipe; `smithing_transform_recipes[]` SmithingTransformRecipe; `smithing_trim_recipes[]` SmithingTrimRecipe<br>gone: `recipes` |

### Packet creative_content

| From | What changes |
| --- | --- |
| 1.16.210 | new: `items[].stack_id` varint<br>gone: `items[].runtime_id` |
| 1.16.220 | new: `items[].entry_id` varint<br>gone: `items[].stack_id`<br>`items[].item`: Item → ItemLegacy |
| 1.21.60 | new: `groups[]` list, its length is varint; `groups[].category` li32, a name; `groups[].name` string; `groups[].icon_item` ItemLegacy; `items[].group_index` varint |
| 1.26.40 | `groups[].category`: li32, a name → u8, a name |

### Packet player_enchant_options

| From | What changes |
| --- | --- |
| 1.16.220 | new: `options[]` EnchantOption<br>gone: `enchant_options` |

### Packet mob_equipment

| From | What changes |
| --- | --- |
| 1.16.210 | new: `window_id` WindowID<br>gone: `windows_id`<br>`runtime_entity_id`: varint → varint64 |
| 1.26.20 | `item`: Item → ItemV4 |

### ItemStackRequests

| From | What changes |
| --- | --- |
| 1.16.210 | gone |

### ItemStackRequest

| From | What changes |
| --- | --- |
| 1.16.210 | new |
| 1.16.220 | `actions[] (type_id results_deprecated).result_items[]`: Item → ItemLegacy |
| 1.17.10 | new: `actions[] (type_id craft_recipe_auto).times_crafted` u8 |
| 1.17.40 | new: `actions[] (type_id craft_grindstone_request).recipe_network_id` zigzag32; `actions[] (type_id craft_grindstone_request).cost` zigzag32; `actions[] (type_id craft_loom_request).pattern` string<br>`actions[].type_id` can also be `craft_grindstone_request`, `craft_loom_request`<br>`actions[].type_id` has other numbers for `non_implemented` (14 → 16), `results_deprecated` (15 → 17) |
| 1.18.11 | new: `actions[] (type_id place_in_container, take_out_container).count` u8; `actions[] (type_id place_in_container, take_out_container).source` StackRequestSlotInfo; `actions[] (type_id place_in_container, take_out_container).destination` StackRequestSlotInfo<br>`actions[].type_id` can also be `place_in_container`, `take_out_container`<br>`actions[].type_id` has other numbers for 11 names |
| 1.19.30 | new: `cause` li32, a name |
| 1.19.40 | new: `actions[] (type_id craft_recipe_auto).ingredients[]` RecipeIngredient<br>`cause` can also be `slash_command_non_chat` |
| 1.19.50 | `cause` can also be `scoreboard_text`, `ticking_area_text` |
| 1.19.70 | `cause` can no longer be `scoreboard_text`, `ticking_area_text` |
| 1.20.0 | `cause` can also be `kick_command`, `title_command`, `summon_command`<br>`cause` can no longer be `slash_command_non_chat` |
| 1.21.20 | new: `actions[] (type_id craft_recipe, craft_creative, craft_grindstone_request, craft_loom_request).times_crafted` u8; `actions[] (type_id craft_recipe_auto).times_crafted_2` u8 |
| 1.26.40 | new: `actions[].legacy_type_id` u8<br>gone: `actions[] (type_id place_in_container, take_out_container).count`, `actions[] (type_id place_in_container, take_out_container).source`, `actions[] (type_id place_in_container, take_out_container).destination`, `actions[] (type_id craft_recipe_auto).times_crafted_2`<br>`actions[].type_id`: u8, a name → varint, a name<br>`actions[] (type_id mine_block).network_id`: zigzag32 → li32<br>`actions[] (type_id craft_recipe_auto).ingredients[]`: RecipeIngredient → RecipeIngredient2<br>`actions[] (type_id craft_grindstone_request).recipe_network_id`: zigzag32 → li32<br>`actions[] (type_id results_deprecated).result_items[]`: ItemLegacy → ItemStackRequestInstanceDescriptor<br>`actions[].type_id` can no longer be `place_in_container`, `take_out_container`<br>`actions[].type_id` has other numbers for 11 names |
| 1.26.60 | new: `actions[] (type_id craft_reserved).reserved_id` string; `actions[] (type_id craft_reserved).times_crafted` u8<br>`actions[].type_id` can also be `craft_reserved`<br>`actions[].type_id` has other numbers for `non_implemented` (16 → 17), `results_deprecated` (17 → 18) |
| 1.26.70 | new: `actions[] (type_id craft_disc_press).track_sound_event_id` string; `actions[] (type_id craft_disc_press).times_crafted` u8<br>gone: `actions[] (type_id craft_reserved).reserved_id`, `actions[] (type_id craft_reserved).times_crafted`<br>`actions[].type_id` can also be `craft_disc_press`<br>`actions[].type_id` can no longer be `craft_reserved` |

### ItemStackResponses

| From | What changes |
| --- | --- |
| 1.16.210 | new: `[].status` u8, a name; `[] (status ok).containers[]` list, its length is varint; `[] (status ok).containers[].slot_type` ContainerSlotType; `[] (status ok).containers[].slots[]` list, its length is varint; `[] (status ok).containers[].slots[].slot` u8; `[] (status ok).containers[].slots[].hotbar_slot` u8; `[] (status ok).containers[].slots[].count` u8; `[] (status ok).containers[].slots[].item_stack_id` zigzag32; `[] (status ok).containers[].slots[].custom_name` string; `[] (status ok).containers[].slots[].durability_correction` zigzag32<br>gone: `[].result`, `[] (result 0).containers[]`, `[] (result 0).containers[].container_id`, `[] (result 0).containers[].slots[]`, `[] (result 0).containers[].slots[].slot`, `[] (result 0).containers[].slots[].hotbar_slot`, `[] (result 0).containers[].slots[].count`, `[] (result 0).containers[].slots[].item_stack_id`, `[] (result 0).containers[].slots[].custom_name` |
| 1.21.20 | `[] (status ok).containers[].slot_type`: ContainerSlotType → FullContainerName |
| 1.21.50 | new: `[] (status ok).containers[].slots[].filtered_custom_name` string |
| 1.26.40 | new: `[].containers_presence` bool; `[].containers?` optional; `[].containers?[]` list, its length is varint; `[].containers?[].slot_type` FullContainerName; `[].containers?[].slots[]` list, its length is varint; `[].containers?[].slots[].slot` u8; `[].containers?[].slots[].hotbar_slot` u8; `[].containers?[].slots[].count` u8; `[].containers?[].slots[].item_stack_id_presence` bool; `[].containers?[].slots[].item_stack_id?` zigzag32; `[].containers?[].slots[].custom_name` string; `[].containers?[].slots[].filtered_custom_name?` string; `[].containers?[].slots[].durability_correction` zigzag32<br>gone: `[] (status ok).containers[]`, `[] (status ok).containers[].slot_type`, `[] (status ok).containers[].slots[]`, `[] (status ok).containers[].slots[].slot`, `[] (status ok).containers[].slots[].hotbar_slot`, `[] (status ok).containers[].slots[].count`, `[] (status ok).containers[].slots[].item_stack_id`, `[] (status ok).containers[].slots[].custom_name`, `[] (status ok).containers[].slots[].filtered_custom_name`, `[] (status ok).containers[].slots[].durability_correction` |
| 1.26.51 | gone: `[].containers_presence`, `[].containers?[].slots[].item_stack_id_presence` |

### ItemStacks

| From | What changes |
| --- | --- |
| 1.16.220 | `[]`: ItemStack → Item |
| 1.26.40 | `[]`: Item → ItemV4 |

### FullContainerName

| From | What changes |
| --- | --- |
| 1.21.20 | new |
| 1.21.30 | new: `dynamic_container_id?` lu32<br>gone: `dynamic_container_id` |

### Item

| From | What changes |
| --- | --- |
| 1.16.220 | new: `(network_id other).count` lu16; `(network_id other).metadata` varint; `(network_id other).has_stack_id` u8; `(network_id other).stack_id (has_stack_id other)` zigzag32; `(network_id other).block_runtime_id` zigzag32; `(network_id other).extra (network_id /ShieldItemID)` its length in bytes (varint), then; `(network_id other).extra (network_id /ShieldItemID)` ItemExtraDataWithBlockingTick; `(network_id other).extra (network_id other)` its length in bytes (varint), then; `(network_id other).extra (network_id other)` ItemExtraDataWithoutBlockingTick<br>gone: `(network_id other).auxiliary_value`, `(network_id other).has_nbt`, `(network_id other).nbt (has_nbt true).version`, `(network_id other).nbt (has_nbt true).nbt`, `(network_id other).can_place_on[]`, `(network_id other).can_destroy[]`, `(network_id 355).blocking_tick` |
| 1.26.40 | gone |

### ItemV4s

| From | What changes |
| --- | --- |
| 1.26.30 | new |

### ItemV4

| From | What changes |
| --- | --- |
| 1.26.20 | new |
| 1.26.40 | `stack_id (has_stack_id true)`: ItemV4NetIdVariant → zigzag32 |

### ItemStack

| From | What changes |
| --- | --- |
| 1.16.210 | new: `stack_id` zigzag32<br>gone: `runtime_id` |
| 1.16.220 | gone |

### Transaction

| From | What changes |
| --- | --- |
| 1.16.210 | new: `legacy` TransactionLegacy; `actions` TransactionActions; `transaction_data (transaction_type item_use)` TransactionUseItem<br>gone: `legacy_request_id`, `legacy_transactions (legacy_request_id other)[]`, `legacy_transactions (legacy_request_id other)[].container_id`, `legacy_transactions (legacy_request_id other)[].changed_slots[]`, `legacy_transactions (legacy_request_id other)[].changed_slots[].slot_id`, `network_ids`, `inventory_actions[]`, `inventory_actions[].source_type`, `inventory_actions[] (source_type container).inventory_id`, `inventory_actions[] (source_type world_interaction).flags`, `inventory_actions[] (source_type craft, craft_slot).action`, `inventory_actions[].slot` and 11 more |
| 1.26.30 | new: `transaction_type?` varint, a name; `actions?` TransactionActions<br>gone: `transaction_type`, `actions`<br>`transaction_data (transaction_type item_use_on_entity, item_release).action_type`: varint, a name → zigzag32, a name<br>`transaction_data (transaction_type item_use_on_entity, item_release).held_item`: Item → ItemV4 |
| 1.26.51 | new: `transaction_type` varint, a name; `actions` TransactionActions<br>gone: `transaction_type?`, `actions?` |
| 1.26.60 | new: `transaction_data (transaction_type item_use_on_entity, item_release).hand` u8, a name |

### WindowType

| From | What changes |
| --- | --- |
| 1.16.210 | `the value`: u8, a name → i8, a name<br>`the value` can also be `none`, `inventory` |
| 1.19.50 | `the value` can also be `chest_boat` |
| 1.20.50 | `the value` can also be `decorated_pot`, `crafter` |
| 1.26.70 | `the value` can also be `disc_press`, `virtual_container` |

### BlockCoordinates

| From | What changes |
| --- | --- |
| 1.26.10 | `y`: varint → zigzag32 |

### Recipes

| From | What changes |
| --- | --- |
| 1.16.220 | `[].recipe (type shapeless, shulker_box, shapeless_chemistry, shaped, shaped_chemistry).output[]`: Item → ItemLegacy<br>`[].recipe (type furnace, furnace_with_metadata).output`: Item → ItemLegacy |
| 1.19.60 | new: `[].recipe (type smithing_transform).recipe_id` LatinString; `[].recipe (type smithing_transform).base` RecipeIngredient; `[].recipe (type smithing_transform).addition` RecipeIngredient; `[].recipe (type smithing_transform).result` ItemLegacy; `[].recipe (type smithing_transform).tag` string; `[].recipe (type smithing_transform).network_id` varint<br>`[].type` can also be `smithing_transform` |
| 1.19.80 | new: `[].recipe (type smithing_transform, smithing_trim).template` RecipeIngredient; `[].recipe (type smithing_trim).recipe_id` LatinString; `[].recipe (type smithing_trim).input` RecipeIngredient; `[].recipe (type smithing_trim).addition` RecipeIngredient; `[].recipe (type smithing_trim).block` string; `[].recipe (type smithing_trim).network_id` varint<br>`[].type` can also be `smithing_trim` |
| 1.20.80 | new: `[].recipe (type shaped, shaped_chemistry).assume_symmetry` bool |
| 1.21.0 | new: `[].recipe (type shapeless, shapeless_chemistry, shaped, shaped_chemistry).unlocking_requirement` RecipeUnlockingRequirement |
| 1.21.42 | new: `[].recipe (type shulker_box).unlocking_requirement` RecipeUnlockingRequirement |
| 1.26.40 | gone |

### MaterialReducer

| From | What changes |
| --- | --- |
| 1.17.30 | new |
| 1.18.0 | `mix`: varint → zigzag32<br>`items.network_id`: varint → zigzag32<br>`items.count`: varint → zigzag32 |

### ShapedRecipe

| From | What changes |
| --- | --- |
| 1.26.40 | new |

### ShapelessRecipe

| From | What changes |
| --- | --- |
| 1.26.40 | new |

### MultiRecipe

| From | What changes |
| --- | --- |
| 1.26.40 | new |

### SmithingTransformRecipe

| From | What changes |
| --- | --- |
| 1.26.40 | new |

### SmithingTrimRecipe

| From | What changes |
| --- | --- |
| 1.26.40 | new |

### ItemLegacy

| From | What changes |
| --- | --- |
| 1.16.220 | new |
| 1.26.40 | new: `count` lu16; `metadata` varint; `block_runtime_id` zigzag32; `extra (network_id /ShieldItemID, other)` its length in bytes (varint), then; `extra (network_id /ShieldItemID)` ItemExtraDataWithBlockingTick; `extra (network_id other)` ItemExtraDataWithoutBlockingTick<br>gone: `(network_id other).count`, `(network_id other).metadata`, `(network_id other).block_runtime_id`, `(network_id other).extra (network_id /ShieldItemID)`, `(network_id other).extra (network_id /ShieldItemID)`, `(network_id other).extra (network_id other)`, `(network_id other).extra (network_id other)` |

### EnchantOptions

| From | What changes |
| --- | --- |
| 1.16.220 | gone |

### EnchantOption

| From | What changes |
| --- | --- |
| 1.16.220 | new |
| 1.26.20 | `cost`: varint → u8 |

### StackRequestSlotInfo

| From | What changes |
| --- | --- |
| 1.16.210 | new: `slot_type` ContainerSlotType; `slot` u8<br>gone: `container_id`, `slot_id` |
| 1.21.20 | `slot_type`: ContainerSlotType → FullContainerName |
| 1.26.40 | `stack_id`: zigzag32 → li32 |

### RecipeIngredient

| From | What changes |
| --- | --- |
| 1.19.30 | new: `type` u8, a name; `(type int_id_meta).network_id` li16; `(type int_id_meta).metadata (network_id other)` li16; `(type molang).expression` string; `(type molang).version` u8; `(type item_tag).tag` string; `(type string_id_meta).name` string; `(type string_id_meta).metadata` li16; `count` zigzag32<br>gone: `network_id`, `(network_id other).network_data`, `(network_id other).count` |
| 1.19.70 | new: `(type complex_alias).name` string<br>`type` can also be `complex_alias` |
| 1.26.40 | new: `(type invalid).metadata` zigzag32; `(type valid).descriptor_type` string; `(type valid) (descriptor_type empty).metadata` zigzag32; `(type valid) (descriptor_type name).name` string; `(type valid) (descriptor_type name).metadata` zigzag32; `(type valid) (descriptor_type molang).expression` string; `(type valid) (descriptor_type molang).version` li16; `(type valid) (descriptor_type item_tag).tag` string; `(type valid) (descriptor_type item_tag).metadata` zigzag32<br>gone: `(type int_id_meta).network_id`, `(type int_id_meta).metadata (network_id other)`, `(type molang).expression`, `(type molang).version`, `(type item_tag).tag`, `(type string_id_meta, complex_alias).name`, `(type string_id_meta).metadata`<br>`type`: u8, a name → varint, a name<br>`type` can also be `valid`<br>`type` can no longer be `int_id_meta`, `molang`, `item_tag`, `string_id_meta`, `complex_alias` |

### RecipeIngredient2

| From | What changes |
| --- | --- |
| 1.26.40 | new |

### ItemStackRequestInstanceDescriptor

| From | What changes |
| --- | --- |
| 1.26.40 | new |

### ContainerSlotType

| From | What changes |
| --- | --- |
| 1.16.210 | new |
| 1.19.50 | `the value` can also be `recipe_book`<br>`the value` has other numbers for 39 names |
| 1.19.80 | `the value` can also be `smithing_table_template` |
| 1.20.50 | `the value` can also be `crafter` |
| 1.21.20 | `the value` can also be `dynamic` |
| 1.21.60 | `the value` can also be `registry` |
| 1.26.10 | `the value` can also be `recipe_food`, `recipe_blocks`, `recipe_furnace_items` |
| 1.26.60 | `the value` can also be `reserved_container_a`, `reserved_container_b`, `reserved_container_c`, `reserved_container_d` |
| 1.26.70 | `the value` can also be `disc_press_block`, `disc_press_dye`, `disc_press_disc`, `disc_press_result_preview`, `virtual_container`<br>`the value` can no longer be `recipe_furnace_items`, `reserved_container_a`, `reserved_container_b`, `reserved_container_c`, `reserved_container_d` |

### ItemExtraDataWithBlockingTick

| From | What changes |
| --- | --- |
| 1.16.220 | new |

### ItemExtraDataWithoutBlockingTick

| From | What changes |
| --- | --- |
| 1.16.220 | new |

### ItemV4NetIdVariant

| From | What changes |
| --- | --- |
| 1.26.20 | new |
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

### TransactionUseItem

| From | What changes |
| --- | --- |
| 1.16.210 | new |
| 1.16.220 | `hotbar_slot`: varint → zigzag32 |
| 1.21.20 | new: `trigger_type` varint, a name; `client_prediction` varint, a name |
| 1.21.111 | `action_type` can also be `attack` |
| 1.26.10 | new: `client_cooldown_state` u8, a name |
| 1.26.30 | `action_type`: varint, a name → zigzag32, a name<br>`trigger_type`: varint, a name → u8, a name<br>`face`: zigzag32 → u8<br>`held_item`: Item → ItemV4<br>`client_prediction`: varint, a name → u8, a name |
| 1.26.51 | new: `hand` u8, a name |

### RecipeUnlockingRequirement

| From | What changes |
| --- | --- |
| 1.21.0 | new |
| 1.26.40 | new: `ingredients?` optional; `ingredients?[]` RecipeIngredient<br>gone: `ingredients (context none)[]`<br>`context`: u8, a name → zigzag32, a name |

### ShortString

| From | What changes |
| --- | --- |
| 1.16.220 | new |

### WindowIDZigzag32

| From | What changes |
| --- | --- |
| 1.16.220 | new |

Without a change since 1.16.201, or since they are there: Packet item_stack_response, Packet inventory_transaction, Packet container_open, Packet container_set_data, Packet update_trade, WindowIDVarint, WindowID, PotionTypeRecipes, PotionContainerChangeRecipes, LatinString, Enchant.
