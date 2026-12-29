# Each screen

The slots of `ui` belong to the player and have a number of their own. The others are of the block or the entity, from 0 on.
[examples.md](examples.md) has a recorded request for each action, [versions.md](versions.md#what-the-code-does) the exact versions.

| Screen | Slots | Action |
| --- | --- | --- |
| Everywhere | `cursor` 0; `hotbar` 0-8, `inventory` 9-35; `armor` 0-3; `offhand` 1 | `take`, `place`, `swap`, `drop` |
| Inventory | `crafting_input` 28-31 | `craft_recipe` |
| Crafting table | `crafting_input` 32-40 | `craft_recipe` |
| Recipe book | none: from the inventory | `craft_recipe_auto` |
| Anvil | `anvil_input` 1, `anvil_material` 2 | `optional` |
| Enchanting table | `enchanting_input` 14, `enchanting_lapis` 15 | `craft_recipe` |
| Grindstone | `grindstone_input` 16, `grindstone_additional` 17 | `craft_grindstone_request` |
| Loom | `loom_input` 9, `loom_dye` 10, `loom_material` 11 | `craft_loom_request` |
| Smithing table | `smithing_table_input` 51, `_material` 52, `_template` 53 | `craft_recipe` |
| Stonecutter | `stonecutter_input` 3 | `craft_recipe` |
| Cartography table | `cartography_input` 12, `cartography_additional` 13 | `optional` |
| Beacon | `beacon_payment` 27 | `beacon_payment` |
| Trading | `trade2_ingredient1` 4, `trade2_ingredient2` 5 | `craft_recipe` |
| Furnaces | `furnace_ingredient`, `blast_furnace_ingredient` or `smoker_ingredient` 0; `furnace_fuel` 1, `furnace_output` 2 | only moves |
| Brewing stand | `brewing_input` 0, `brewing_result` 1-3, `brewing_fuel` 4 | only moves |
| Chest, barrel, shulker box | `container`, `barrel`, `shulker` | only moves |
| Creative inventory | none | `craft_creative` with the id of `creative_content` |

## Recipe book

From 1.19.40 `craft_recipe_auto` has the ingredients: the items that are really used, not the tag that the recipe has. The
metadata of an item that was asked for by a tag is 32767 (any), and from 1.26.40 the item's own.

Made several times at once, each ingredient has to be of one kind. For two times sticks out of 3 oak and 1 birch planks, one of the two
ingredients would be oak once and birch once: 1.16.201 and 1.19.80 take that, 1.21.42 and 1.26.70 refuse it with
`FailedToMatchExpectedAllowedAnywhereConsumedItem`. Two requests, one of oak and oak and one of oak and birch, do it everywhere.

From 1.26.40 the name of an ingredient is sent instead of its id. 1.26.70 can put the metadata into the name of an ingredient of
`crafting_data`: `minecraft:acacia_planks:0`.

## Anvil

The new name is in the request's `custom_names`, the action has its index, and `cause` is `anvil_text`. Before 1.19.50 the client
sends the name that is shown also when it was not changed. The server works out the result: the client does not say it.

## Enchanting table

`player_enchant_options` comes when the item is in the table. The recipe of the request is the offer's `option_id`. The enchantments are in the order held, self, equip, after the ones that the item had. Offer 1, 2 or
3 uses as many lapis lazuli. The result goes back into the input slot, before the lapis lazuli is used.

## Grindstone

- `recipe_network_id` is no recipe. It is the stack id of the item, or the id of the request that has put it there when that was the last
  change.
- The result loses its enchantments but keeps curses. From 1.17.10 it has `RepairCost` 0.
- Two items: what is left of both is added, and 5% of the full durability.

## Loom

The pattern is its code: `bo` is a border. The result has `Patterns`, and from 1.20.80 also `Type`.

## Furnaces and the brewing stand

`container_set_data` has how far they are, in ticks. A furnace says nothing before it burns.

| Property | Furnace, blast furnace, smoker | Brewing stand |
| --- | --- | --- |
| 0 | since the item was begun: it takes 200, in a blast furnace and a smoker 100 | until the potions are done |
| 1 | that the fire still burns | how often it can brew without new fuel: not ticks |
| 2 | that the fuel burns in all: a stick 100, coal 1600; half of it in a blast furnace | what 1 was with the fuel new |

The server takes the fuel out of its slot in the tick in which it is put there: the `inventory_slot` for that comes after the answer to the
request, and counts.

## Smithing table

The template is used from 1.20. 1.19.80 already has a place for it in its recipes, but it is empty there. A trim adds
`Trim: { Material, Pattern }`: the material without `_ingot`, `_shard`, `_lazuli` or `_brick`, the pattern without
`_armor_trim_smithing_template`.

## Trading

The offers are NBT in `update_trade`. The recipe of the request is the offer's `netId`. `buyCountA` and `buyCountB` are the prices, as they are
now.

## Crafting many

From 1.21.20 every craft but `optional`, of the anvil and the cartography table, can say `times_crafted`. From 1.17.10 only `craft_recipe_auto` can, and before that nothing but
`results_deprecated` says how often the recipe book makes a recipe. A grid then needs a request for each.

## From 1.26.40

A block that a craft makes has the number of its state as metadata: a dispenser is 3. In a slot it is 0. The server also accepts 0
in the request.

## Not covered

- Recipes whose result only the game knows (kind `multi`), unless another recipe makes the same: `craftFromGrid` has `like` for that.
- Bundles: the id of a bundle is read, written and kept with its slots, but there is no action for it, and no recording.
- `mine_block`, and the screens of the education edition.
- `disc_press` and `virtual_container`, which are new in 1.26.70: no recording has them.
- A `craft_creative` that says one item and takes 64: the fixtures have it as `not explained yet`.
- Horses and the crafter have recordings of moves, but no test with a real server.
