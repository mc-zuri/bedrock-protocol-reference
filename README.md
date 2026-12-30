# bedrock-protocol-reference

How the Minecraft Bedrock protocol works, one topic at a time: code that does it, documentation of what goes over the wire
and what differs between the versions, and tests that prove both against recordings of the vanilla client and real servers.
It covers the 54 versions of [minecraft-data](https://github.com/PrismarineJS/minecraft-data) from 1.16.201 to 1.26.70, on
[bedrock-protocol](https://github.com/PrismarineJS/bedrock-protocol).

Use it to look up how something is done, or to check that a change of minecraft-data is right on every version.

It is one client. What it can do so far:

| Topic | |
| --- | --- |
| [Inventory](docs/inventory/README.md) | Item stack requests: moving items, containers, crafting, trading and all workstations. [How it works](docs/inventory/how-it-works.md), [each screen](docs/inventory/screens.md), [versions](docs/inventory/versions.md), [recorded packets](docs/inventory/examples.md) |
| [World](docs/world/README.md) | Blocks: chunks, sections, the cache, every packet that changes a block, digging and placing. [How it works](docs/world/how-it-works.md), [versions](docs/world/versions.md) |

## Start

Node 24 or newer runs the TypeScript as it is. `setup` comes before `install`, which needs what it generates.

```sh
git submodule update --init
npm run setup
npm install
npm test
```

| Command | |
| --- | --- |
| `npm run test:changed` | While you work: only the tests of what has changed since the last commit, on the latest two versions. Some seconds |
| `npm run test:fast` | Before a commit: all tests but the slow ones, on the latest two versions. About 20 seconds |
| `npm test` | All tests without a server, on all versions, about 90 seconds. It first checks that the generated documentation is up to date |
| `npm run coverage` | The same tests: fails when a line, a branch or a function of `src` is in none of them |
| `npm run validate` | What a change of minecraft-data fixes and breaks: [how](docs/validate.md) |
| `BEDROCK_SERVERS=<folder> npm run test:e2e` | Real servers: the folder has one for each build, such as `1.21.93.1` |
| `npm run demo` | Plays on a server [in the browser](demo/README.md) |
| `npm run mcp` | Lets an AI play, [over MCP](mcp/README.md) |
| `npm run typecheck` | The strictest checks of TypeScript |
| `npm run types` | Makes the packet types again, after a change of minecraft-data |
| `npm run docs` | Makes the version tables and the examples again |

`VERSION=1.26.70` in the environment limits any test to one version.

## Use

```ts
import { readFileSync } from 'node:fs'
import { Client, Crew, own, Structure } from 'bedrock-protocol-reference'

const client = await Client.connect({ host: '127.0.0.1', port: 19132, version: '1.21.42', username: 'Tester' })

const { player, world, entities, inventory: items } = client

world.blockAt({ x: 1, y: -60, z: 2 })              // { name: 'oak_log', states: { pillar_axis: 'y' }, position }
entities.nearest('cow', 10)                        // { id, entity, distance }
items.find('stick')                                // { place, item }, and items.count('stick')

await player.equip('iron_pickaxe')                 // into the hand, or 'offhand', 'head', 'chest', 'legs', 'feet'
await player.goto({ x: 4, y: -59, z: 2 })          // walks, jumps and swims there: { range: 3 } is near enough
await player.goto(there, { jumpGaps: true, maxDrop: 5, avoidEntities: true, sprint: false })
await player.goto(there, { avoidMobs: true })      // keeps away from what attacks, and runs from a creeper that is lit
await player.goto(there, { pourWater: true })      // down from any height, with a bucket of water
await player.goto(there, { dig: true })            // through walls and the ground, with the best tool
await player.goto(there, { build: 'dirt' })        // over bridges and up pillars of it
await player.goto(there, { openDoors: true })      // and trapdoors, and the gates of fences: it leaves them open
await player.goto(there, { boats: true })          // over water in a boat that it has, or that floats there: it leaves it on the other side
await player.goto(there, { fly: true })            // in creative, also to a place in the air
await player.goto(there, { glide: true })          // with the elytra that it wears, and its firework rockets
await player.build(Structure.read(readFileSync('house.mcstructure')), { at: { x: 8, y: -60, z: 0 }, chests: [chest] })
await player.build(world.copy(corner, other), { at: there, turns: 1 })
await player.build(world.design({ x: 5, y: 3, z: 1 }, ({ y }) => y ? 'oak_planks' : 'stone'), { at: there })
using crew = await Crew.connect(['One', 'Two'].map(username => ({ host, port, version, username })))
await crew.build(house, { at: there, chests: [chest] })   // together, each its part: `crew.clients` are the players
await player.follow(cow.id, { range: 3 })           // until it is gone, or `signal` ends it
await player.equipBestTool({ x: 1, y: -60, z: 2 }) // the fastest that gets out what the block drops
await player.dig({ x: 1, y: -60, z: 2 })           // with what is in the hand
await player.toss('dirt', 10)
await player.consume()                             // what is in the hand
const stop = player.eatWhenHungry()                // by itself, while it does nothing else
await player.craft('iron_pickaxe')                 // from logs and ingots too: makes the planks and sticks first
await player.fish()                                // with a rod in the hand: gives what was caught
await player.mendElytras({ chest })                // those with Mending, with the bottles o' enchanting in a chest
await player.sleep({ x: 3, y: -60, z: 2 })         // in a bed, at night
await client.chat.whisper('Somebody', 'hello')

const inventory = await client.openInventory()
await inventory.move(own(0), own(20), 3)           // a part of a stack

const chest = await client.openBlock({ x: 2, y: 64, z: 2 }, 'container')
await chest.deposit('dirt')                        // all that there is room for: gives how many
await chest.withdraw('diamond', 3)                 // just 3, or an error

const furnace = await client.openBlock({ x: 1, y: 64, z: 1 }, 'furnace')
await furnace.smelt({ item: 'beef', fuel: 'coal', count: 20 })   // takes the 3 coal that this needs, and waits
await furnace.putInput('beef')                     // or slot by slot: putFuel, takeInput, takeFuel, takeOutput
furnace.output                                     // what is in it

const anvil = await client.openBlock({ x: 1, y: 64, z: 2 }, 'anvil')
const { place, item } = await anvil.combine({ item: 'iron_sword', name: 'Sting' })
await anvil.close()

const crafter = await client.openBlock({ x: 3, y: 64, z: 1 }, 'crafter')   // from 1.21
await crafter.lay('bread', 4)                      // the items of 4, and shuts the cells that stay empty: or cell by cell with putCell and shutCell
await crafter.crafted()                            // after the next pulse of redstone: what it has thrown out

await player.putBook({ x: 3, y: 64, z: 2 })        // on a lectern; takeBook gets it back
const lectern = await client.openBlock({ x: 3, y: 64, z: 2 }, 'lectern')
await lectern.turnTo(3)                            // lectern.page, and lectern.book: { title, author, pages }

const donkey = await client.openEntity(entities.nearest('donkey').id, 'horse')   // tame; also while the player rides it
await donkey.putSaddle()                           // or putArmor, on a horse
if (donkey.hasChest) await donkey.deposit('dirt')

client.disconnect()
```

`connect` plays offline. `offline: false` signs in with a Microsoft account, and `onMsaCode` gets the code for that; the tokens stay in
`profilesFolder`, by `username`. A Realm takes the place of the address: by an invite, by its id, or one of those that the account may join.
A server with RakNet can be behind a SOCKS5 proxy that relays datagrams; the sign-in goes past it.

```ts
await Client.connect({ realm: { invite: 'https://realms.gg/…' }, version, username: 'main', onMsaCode: ({ verification_uri, user_code }) => { console.log(verification_uri, user_code) } })
await Client.connect({ realm: { pick: realms => realms.find(({ name }) => name === 'Home') }, version, username: 'main' })
await Client.connect({ host, port, version, proxy: 'socks5://name:password@127.0.0.1:1080' })
```

The player that `connect` gives falls, walks and is pushed as in the game, also when nothing is asked of it: `physics: false` leaves it
where the server puts it. A `Client` made with `new` has only the physics that it is given.

`player.goto` needs that physics. It plans with [mineflayer-pathfinder](https://github.com/mc-zuri/mineflayer-pathfinder/tree/bedrock-viewer),
goes around lava, fire and falls of more than 3 blocks, and looks for another way when a block changes. With `dig` it breaks
blocks, but none beside water or lava, under sand, or that holds something. With `build` it places those
blocks, and with `openDoors` it opens doors, trapdoors and gates, but none of iron. It does not climb ladders. A long way it goes in parts,
and looks for the next one while it walks: also beyond the chunks that the server has sent, as long as that sends more. Where there is no way it says `not_possible`.

`player.build` needs it too. It puts up what an `.mcstructure` file says, or what `world.copy` has kept (`write()` makes a file of that), as the
game places it: stairs, doors and beds with their sides, signs with their text, and repeaters with their delay. It clears what is in the way, but not
water, builds from the lowest layer up, stands on a scaffold of `dirt` (`scaffold: 'cobblestone'`), and takes that away in the end. `structure.materials()`
says what it takes. What the player lacks comes from the `chests`; without them it begins only when it has all. What was stopped goes on when it is asked for again,
with the scaffold that the `buildProgress` event said last as `left`. The result has what it did not place, and why: plants, liquids, banners,
heads, and what takes more than one item or some power; and as `left` the scaffold that stays in a room without a way in.

`Crew` has several players in one process. They build together: each begins with its own part and helps the others then, and when one
of them drops out they do its part too. Players of your own do so with the same `board: new Board()` in `player.build`.

`client.player` is how the player is and all that it does; `world`, `entities` and `inventory` only tell what there is. Names are
without `minecraft:`. Where an item, a block or an entity is asked for, a name, a RegExp for the name or a function will do:
`player.toss(/_log$/)`, `world.findBlocks(({ states }) => states.lit === 1)`.

`player.craft` makes at least so many of an item. `client.recipes.plan` tells before, or without, what it will do:

```ts
const { steps, missing, needsTable } = client.recipes.plan('piston')
steps.map(({ recipe, times }) => `${times} ${recipe.results[0].name}`)
missing                                            // [{ name: 'cobblestone', count: 4, items: ['cobblestone'] }, ...]: empty when it can be done
```

`craft` does nothing when something is missing: it throws a `MissingItemsError`, which has the same `missing`.

`client.events` tells what has happened. Its names say what it is about and what happens to it, as in
`entityDie`; a verb alone is for the player itself, as in `die`. An event always gives an object:

```ts
const stop = client.events.on('healthChange', ({ health }) => { })
client.events.on('die', ({ position }) => { })
const { entity } = await client.events.next('entitySpawn', ({ entity }) => entity.type === 'cow')
```

`client.forms` has what the server asks the player. A button is chosen by its text or its number from 0, and a form is filled in by the
texts of its fields: the others stay as they are.

```ts
const menu = await client.forms.nextActionForm()   // menu.title, menu.content, menu.buttons: [{ text, image }], and menu.elements
menu.select('Shop')                                // or menu.cancel()

const settings = await client.forms.nextModalForm()
settings.submit({ Name: 'Steve', Music: false, Color: 'red' })   // or a value for each of settings.fields

const npc = await client.forms.nextNpc()           // npc.name, npc.text, npc.buttons
npc.select('Trade')
npc.close()
```

`forms.current`, `forms.npc`, `forms.script` for the screens of scripts, and `forms.settings`, after `openSettings()`, are what is open now. Texts that the server only names, as
`{ translate: 'gui.yes' }`, are in English.

What waits takes `{ ticks, signal }` last, or with its other options. `ticks` is the most that all of it may take, and a signal ends it
early. The player does one thing at a time: what is asked for while another one goes on waits for its turn.

```ts
await player.dig(at, { signal: AbortSignal.timeout(30_000) })
await furnace.smelt({ item: 'beef', fuel: 'coal', ticks: 400 })
```

A promise is resolved when the server has done it, and otherwise rejected with an `ActionError`. Its `code` says why:

| `code` | |
| --- | --- |
| `not_possible` | It can not be done as things are: a screen is closed, an item is missing. A `MissingItemsError` has what a craft needs |
| `refused` | The server has said no. A `RequestError` has its status, a `CommandError` its messages |
| `timeout` | It has not happened in time: a `TimeoutError` |
| `cancelled` | By the signal, or by `stopDigging` |
| `disconnected` | The connection has ended |

## How it is made

The packets of the server wait in a queue. A tick, every 50 ms, takes them into the state in the order they came, runs the
systems, which send what the client says by itself, and wakes whoever waits.

| | |
| --- | --- |
| `src/state/` | All that the client knows, as plain data: `globals` for the session (the registry of blocks and items, recipes), `player`, `inventory`, `screen`, `entities`, `world`, `requests` |
| `src/state/handlers/` | One file for each packet of the server: `(state, packet) => void`. Nothing else takes a packet into the state |
| `src/actions/` | One file for each thing to do with items: makes the request from the state, without changing it |
| `src/protocol/` | Packets as bytes and types, the schemas, what differs between the versions, and in `codecs/` one file for each packet to send |
| `src/client/` | `Client`: the queue, the tick and the waits. `systems/` has what it sends in each tick |
| `src/build/` | Buildings: files, how each block is placed, and `player.build` |
| `src/screens/` | One class for each screen, with what can be done in it |

`client.state`, `stacks`, `pointer` and `send` are the layer below, for what the rest can not do. `client.internals` is what the parts of
the client need of each other: it can change at any time.

Only `src/client` and `src/screens` send and wait. The rest are functions of the state, and can be used without a connection. All
waits are in ticks, so a test with a `ManualClock` waits for nothing:

```ts
const clock = new ManualClock()
const client = new Client(connection, '1.21.42', { clock, limits: { answer: 100 } })
await clock.tick(20)
```

`client.problems` has the packets that could not be read, and what a handler has failed at.

## More

- [Validate a change of minecraft-data](docs/validate.md)
- [Add a packet or a topic](docs/add-a-packet.md)

## License

[MIT](LICENSE)
