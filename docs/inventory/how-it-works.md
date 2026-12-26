# How it works

The server owns every inventory. The client asks for a change with an `item_stack_request`, says what it expects to happen, and
the server accepts all of it or nothing. This page is about the order of the packets and the ids in them.
[screens.md](screens.md) has each screen, [versions.md](versions.md) what changed when, [examples.md](examples.md) real packets.

## Join

1. `start_game` has the network id of each item (`itemstates`), and says whether block ids are hashes
   (`block_network_ids_are_hashes`). From 1.21.60 the items come in `item_registry` instead. The ids differ between versions: nothing
   can be read or written without this list. The shield needs special care: its extra data is longer, so the packet reader has to
   know its id.
2. `crafting_data` has the recipes with their ids, `creative_content` the creative items with theirs. Requests use these ids.
3. After the spawn the client sends `player_auth_input` every tick. From 1.21.20 it also has to send
   `serverbound_loading_screen` with type 1 and then 2, or the server refuses its requests.
4. `inventory_content` fills the windows `inventory`, `armor`, `offhand` and `ui`. `ui` has the slots of all screens that belong to
   the player: the cursor, the crafting grid, the anvil and so on.

## Open a screen

The server accepts requests only while a screen is open, also for the player's own inventory.

| | The client sends | The server answers |
| --- | --- | --- |
| Inventory | `interact` `open_inventory` | `container_open` |
| Block | `inventory_transaction` `item_use`, `click_block`; before 1.19 also `player_action` `interact_block` | `container_open`, and `inventory_content` for a block that keeps items |
| Entity | `interact` `mouse_over_entity`, then `inventory_transaction` `item_use_on_entity` | `container_open`; `update_trade` for a villager, `update_equipment` for a horse |

- The click names the block's runtime id and the item in the hand. If the id is wrong the server opens nothing and sends the right
  one in `update_block`: the client clicks again, 6 ticks later, as the server ignores a click that comes too soon.
- The item in the hand never has its stack id.
- `container_close` has the window's id and the type `none`. The server answers with its own. Before it, the vanilla
  client puts back what is on the cursor and in the slots of a workstation: a `place` for each, or a `drop` when the inventory is full.

## A request

A request has an id and a list of actions: `take`, `place`, `swap`, `drop`, `destroy`, `consume`, `create` and those that start a
craft. Every slot in it has a container, a number and a **stack id**.

- **Request ids** are negative and odd, and go down by 2.
- **Stack ids** are the server's names of stacks. A request has to name the stack that is in the slot now, and 0 for an empty one.
  The server refuses it when the id is an old one.
- A slot that an earlier action of the same request has changed has the **request's own id** as its stack id. So the
  second action can go on with what the first one did.
- The answer, `item_stack_response`, has for each slot the new count and stack id. The next request needs them.

This client waits for each answer. The vanilla client may send the next request before it, or several in one packet: a slot that an
earlier one changed then has that one's id, also when it is empty now.

A slot can have two names: the player's slots are `hotbar` and `inventory` when items are moved, and `hotbar_and_inventory` in
a craft.

### A craft

1. The action that names the recipe or the workstation, such as `craft_recipe`.
2. `results_deprecated` with the items that the client expects. Not for the anvil and the cartography table, and from 1.18.30 not for the
   stonecutter.
3. `consume` for each stack that is used.
4. For a recipe with several results, `create` with the number of the result, before each.
5. `take` or `place` from `creative_output` 50, whose stack id is the request's own.

A result that goes into the hotbar by a number key is a `take`, and the slot is named `hotbar` (seen on 1.26.51).

What the vanilla client says about the results:

- An item that wears out has the tag `Damage`, 0 when it is new, if it comes from the grid. From the recipe book it has not.
- The grid takes several results in their order, the recipe book from the last to the first.
- Results fill the stacks that are not full first, then the first empty slot. An empty NBT compound counts as none.
- When the inventory is full, what is left over goes into the first empty slot of the grid: the 3 buckets of a cake, or the 64 bottles
  of 16 honey blocks. Closing the screen drops them.
- From 1.18.30 fireworks go into the offhand first.
- A shift click makes as many as fit into a stack, one request after the other. After the first one, fireworks and decorated pots go on with
  a recipe of the kind `multi`, whose result only the game knows: the client says the same result as before.
- A dyed bundle or shulker box keeps its tags.

### Accepted

The answer has the custom name and the damage of each stack: the new name of an item from the anvil comes from there. From
1.21.50 it also has the name as the server has filtered it, which may be missing from 1.26.40 on. An answer that accepts but has no slots has moved nothing.

### Refused

`status` is not 0, and there are no slots: everything is as it was. [`src/protocol/results.ts`](../../src/protocol/results.ts) has the names of the
numbers. An old stack id, for example, gives 49, `FailedToValidateSrcSlot`.

## Changes that the server makes

`inventory_slot` and `inventory_content` have the changes from commands, smelting and so on. What the player picks up from the ground
comes in an `inventory_transaction` from the server. An item can land in a slot that a request was going to use: that request is
refused, and a new one has to be made.

## Block ids

An item of a block has the runtime id of one of the block's states. Until 1.19.70 it is the number of the state in the list of all states.
From 1.19.80 the server can use a hash instead: FNV-1a, 32 bits, of the little endian NBT of `{ name, states }` with the states
sorted by name. Before blocks had names of their own, the state also tells which kind it is: `planks` with the fifth state is
acacia, while its metadata says 0. The registry of [prismarine-registry](https://github.com/mc-zuri/prismarine-registry) does this
from `start_game`.
