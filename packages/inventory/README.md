# inventory

A minimal Minecraft Bedrock client for everything that goes through item stack requests: moving items, containers,
crafting, trading and the workstations. One API for every version from 1.16.201 to 1.26.70, on
[bedrock-protocol](https://github.com/PrismarineJS/bedrock-protocol) and
[minecraft-data](https://github.com/PrismarineJS/minecraft-data). Its tests also check minecraft-data's definitions.

- [How it works](docs/how-it-works.md): the packets, their order, and stack ids
- [Each screen](docs/screens.md): slots, actions and quirks
- [What differs between the versions](docs/versions.md)
- [Recorded requests](docs/examples.md)

## Use

```ts
import { InventoryClient, anvil, craft, own } from '@bedrock-reference/inventory'

const client = await InventoryClient.connect({ host: '127.0.0.1', port: 19132, version: '1.21.42', username: 'Tester' })

await client.openInventory()
await client.move(own(0), own(20), 3)              // a part of a stack
await craft(client, 'crafting_table')              // from the recipe book
await craft(client, 'stick', { grid: true })       // through the grid

await client.openBlock({ x: 1, y: 64, z: 2 })
const slot = await anvil(client, { item: 'iron_sword', name: 'Sting' })

await client.close()
client.disconnect()
```

`openEntity` opens villagers and minecarts. The other stations are `beacon`, `brew`, `cartography`, `enchant`,
`grindstone`, `loom`, `smelt`, `smith`, `stonecut` and `trade`; `takeCreative` takes from the creative inventory.
`client.act(name, args)` does a single action of `src/actions`.

- Requests go one at a time. Each waits for its answer, as the next one needs the stack ids in it. Their ids are
  negative and go down by 2, as the vanilla client's do.
- A refused request throws a `RequestError` with the server's reason, and leaves the inventory as it was.
- An item can be picked up between two requests. If it lands in the slot that a request was going to use, the server
  refuses that request.

## How it is made

The client only sends and waits. Everything else is a function of the state, and can be used without a connection:

| | |
| --- | --- |
| `src/state.ts` | All that is known of the game, as plain data |
| `src/handlers/` | One file for each packet of the server: `(packet, state, context) => void` |
| `src/actions/` | One file for each thing to do: makes the request from the state, without changing it |
| `src/packets/` | One file for each packet to send, made from the state |
| `src/containers.ts` | Whose slots each container and each screen has |
| `src/version.ts` | What differs between the versions |

```ts
const clock = new ManualClock()
const client = new InventoryClient(connection, '1.21.42', { clock, limits: { answer: 100 }, state })
await clock.tick(20)
```

All limits are in ticks, so with a `ManualClock` a test waits for nothing.

## Tests

`test/fixtures/<version>/<action>.json` has cases of the vanilla client. Each one is a whole exchange:

| | |
| --- | --- |
| `state` | The least that the client has to know: slots, the open screen, recipes |
| `actions` | What is done, with its arguments. Usually one; the vanilla client can put several requests into a packet |
| `packets` | The client's packet, and what the server says to it. Each one twice: `params`, as minecraft-data reads it, and `hex` |
| `after` | What has changed in the state; `null` is an empty slot or a closed screen |
| `recording` | The build and the scenario of bedrock-observer that it is from |

`test/versions/cases.test.ts` makes two checks of them:

- **Packets:** the hex still reads as `params`, and writes back to the same hex. A change of minecraft-data shows here, also one
  that only gives a field another name or value.
- **Scenario:** from `state`, `actions` make the client's packet to the byte, and the server's packets lead to `after`.

`packets.json` has packets by themselves: a part of `crafting_data` and `creative_content`, a click on a block, a trader, a horse.

A case with a `note` and without `actions` is something that this client does not do. Only its packets are checked.

The other tests: each file of `src` has its unit test beside it, such as `src/client.ts` and `src/client.test.ts`.
`test/versions/writable.test.ts` writes every other packet on every version, and `bytes.test.ts` has the bytes of what no recording
has. `test/e2e` uses every screen on real servers.

### Import recordings

```sh
npm run import -w packages/inventory -- <recording or folder>...              # adds the forms that are missing
npm run import -w packages/inventory -- --version 1.26.70 <recording>...      # of one version only
npm run import -w packages/inventory -- --replace <recording or folder>...    # starts from none
```

It takes `*.proxy.bin` of bedrock-observer, reads the version from the file, and plays it: every packet of the vanilla client is
compared with the one that this client makes, and what differs is printed with the reason, if it is known. From all of them it keeps the
fewest cases that have every form, and leaves out of their state what they do not need. `--replace` is for a change of the
format, or of names in minecraft-data; without it, cases that are there stay as they are.

## What differs from the vanilla client

- It sends a request when the one before it has been answered. The vanilla client may send several at once.
- It makes items whose recipe only the game knows (kind `multi`) only with another recipe that makes the same.
- It has no action for bundles, only their ids in requests, answers and slots, and it sends no `mine_block`.
