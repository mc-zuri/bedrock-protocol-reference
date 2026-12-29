# Inventory

Everything that goes through item stack requests: moving items, containers, crafting, trading and the workstations.

- [How it works](how-it-works.md): the packets, their order, and stack ids
- [Each screen](screens.md): slots, actions and quirks
- [What differs between the versions](versions.md)
- [Recorded requests](examples.md)

## Use

`openInventory`, `openBlock` and `openEntity` give the screen that has opened. `client.screen('anvil')` gives the one that is open, and
`client.closeScreen()` closes any. Every screen has `at`, `move`, `swap`, `drop`, `put`,
`take`, `act` and `close`, and what is its own. `slot(4)` is a slot of a chest and the like, `slots` has those of a workstation by name.
What gives an item gives `{ place, item }`: where it is, and what.

```ts
const inventory = await client.openInventory()
await inventory.craft('stick', 12)                 // at least 12: gives how many. Makes the planks first, if there are none

const furnace = await client.openBlock({ x: 1, y: 64, z: 2 }, 'furnace')
const { place, item } = await furnace.smelt({ item: 'beef', fuel: 'coal' })
await furnace.putInput('beef', 10)                 // the same by hand
await furnace.putFuel('coal', 2)
await furnace.waitForOutput(10)
await furnace.takeOutput()
await furnace.close()                              // gives back what is left in it

const chest = await client.openBlock({ x: 2, y: 64, z: 2 }, 'container')
await chest.put('stick', chest.slot(13), 5)
await chest.deposit('stick')                       // all that there is room for: gives how many
await chest.withdraw(/_log$/, 10)                  // just 10, or an error

const anvil = await client.openBlock({ x: 3, y: 64, z: 2 }, 'anvil')
await anvil.putInput('iron_sword')
anvil.cost('Sting')                                // 1 level
await anvil.takeResult({ name: 'Sting' })
```

A workstation has one call that does it all, and the same for each of its slots:

- `input`, `fuel` and so on are what is in the slot, or undefined.
- `putInput(match, count)` puts items of the player in, from as many stacks as it takes, and gives how many: just `count`, or an error;
  without `count` as many as go in. A slot for one item has no `count`.
- `takeInput(count)` gives what it has taken: `count`, or all.
- `takeResult` takes what the workstation makes of what is in it.

| `openBlock` | In one call | Its slots | And |
| --- | --- | --- | --- |
| `anvil` | `combine({ item, material, count, name })` | `input`, `material` | `takeResult({ name })`, `cost(name)` |
| `beacon` | `pay({ payment, primary, secondary })` | `payment` | `confirm({ primary, secondary })` |
| `brewing_stand` | `brew({ ingredient, bottle, bottles, fuel })` | `ingredient`, `fuel`, `bottles`: `putBottle(match, 0)`, `takeBottle(0)` | `charges`, `timeLeft` |
| `cartography_table` | `draw({ item, additional, name })` | `input`, `additional` | `takeResult({ name })` |
| `crafting_table` | `craft(what, count, { grid })` | `grid`: `putCell(match, 0, count)`, `takeCell(0)` | `takeResult({ times })`, `recipe` |
| `enchanting_table` | `enchant({ item, offer })` | `input`, `lapis` | `offers`, `choose(offer)`: the item stays in it |
| `furnace` | `smelt({ item, fuel, count })` | `input`, `fuel`, `output` | `waitForOutput(count)`, `burnTime`, `progress`. Also a blast furnace and a smoker |
| `grindstone` | `grind({ item, additional })` | `input`, `additional` | `takeResult()` |
| `loom` | `weave({ banner, dye, pattern, material })` | `input`, `dye`, `material` | `takeResult({ pattern })` |
| `smithing_table` | `smith({ item, material, template })` | `input`, `material`, `template` | `takeResult()` |
| `stonecutter` | `cut({ item, result, times })` | `input` | `takeResult({ result, times })`, `recipes` |

`container` is any screen with slots: a chest, a barrel, a hopper, a horse. It has `items(match)`, `deposit(match, count)` and
`withdraw(match, count)` when its slots are all for the same.

`openEntity(id, 'trading')` has `offers` and `buy({ offer, times })`, where `offer` is an index or what is sold; its slots are `first` and
`second`, and it has `takeResult({ offer, times })`. `openInventory` has what a crafting table has, and `takeCreative(name, count)`.
`client.stacks.act(name, args)` does a single action of `src/actions`.

- `craft` counts items, not how often a recipe is made, and makes them besides those that the player has. It plans with the recipes that the
  server has sent, and makes first what is not there: `client.recipes.plan(what, count)` gives its `steps` and what is `missing`, and does
  nothing. It uses what the player has before it makes more, and takes the shortest way. It does not smelt or cut stone, and not every
  way is tried where all can be made of all, such as dyed wool.
- `client.player.craft(what, count, { table })` does it with any screen or none: it uses the crafting screen that is open, or closes what
  is open and opens the player's own, or a crafting table when a step needs one: `table`, else the nearest within reach.
- `client.player.equip`, `unequip` and `toss` use the screen that is open and leave it open, or open the player's own and close it.
  Armor and the off hand need the player's own screen or a crafting table: with another one open the server refuses them, so they throw.
- All that takes more than one request goes one after the other, as does what opens or closes a screen. A screen that is closed throws
  when it is used.
- Requests go one at a time. Each waits for its answer, as the next one needs the stack ids in it. Their ids are
  negative and go down by 2, as the vanilla client's do.
- A refused request throws a `RequestError` with the server's reason, and leaves the inventory as it was.
- An item can be picked up between two requests. If it lands in the slot that a request was going to use, the server
  refuses that request.

## Tests

`test/fixtures/inventory/<version>/<action>.json` has cases of the vanilla client. Each one is a whole exchange:

| | |
| --- | --- |
| `state` | The least that the client has to know: slots, the open screen, recipes |
| `actions` | What is done, with its arguments. Usually one; the vanilla client can put several requests into a packet |
| `packets` | The client's packet, and what the server says to it. Each one twice: `params`, as minecraft-data reads it, and `hex` |
| `after` | What has changed in the state; `null` is an empty slot or a closed screen |
| `recording` | The build and the scenario of bedrock-observer that it is from |

`test/versions/inventory.cases.test.ts` makes two checks of them:

- **Packets:** the hex still reads as `params`, and writes back to the same hex. A change of minecraft-data shows here, also one
  that only gives a field another name or value.
- **Scenario:** from `state`, `actions` make the client's packet to the byte, and the server's packets lead to `after`.

`packets.json` has packets by themselves: a part of `crafting_data` and `creative_content`, a click on a block, a trader, a horse.

A case with a `note` and without `actions` is something that this client does not do. Only its packets are checked.

`inventory.writable.test.ts` writes every other packet on every version, and `inventory.bytes.test.ts` has the bytes of what no
recording has. `test/e2e/inventory.test.ts` uses every screen on real servers.

### Import recordings

```sh
npm run import:inventory -- <recording or folder>...              # adds the forms that are missing
npm run import:inventory -- --version 1.26.70 <recording>...      # of one version only
npm run import:inventory -- --replace <recording or folder>...    # starts from none
```

It takes `*.proxy.bin` of bedrock-observer, reads the version from the file, and plays it: every packet of the vanilla client is
compared with the one that this client makes, and what differs is printed with the reason, if it is known. From all of them it keeps the
fewest cases that have every form, and leaves out of their state what they do not need. `--replace` is for a change of the
format, or of names in minecraft-data; without it, cases that are there stay as they are.

## What differs from the vanilla client

- It sends a request when the one before it has been answered. The vanilla client may send several at once.
- It makes items whose recipe only the game knows (kind `multi`) only with another recipe that makes the same.
- It has no action for bundles, only their ids in requests, answers and slots, and it sends no `mine_block`.
