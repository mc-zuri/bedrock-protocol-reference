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
| `src/version.ts` | What differs between the versions |

```ts
const clock = new ManualClock()
const client = new InventoryClient(connection, '1.21.42', { clock, limits: { answer: 100 }, state })
await clock.tick(20)
```

All limits are in ticks, so with a `ManualClock` a test waits for nothing.

## Tests

- `test/versions/scenarios.test.ts`: from the state that the vanilla client was in, an action gives the packet that it sent, to
  the byte. `test/scenarios` has a state, an action and a packet for each form of each version. `node scripts/scenarios.ts
  <recordings>` makes them: it plays whole recordings of bedrock-observer through the handlers, compares every packet, and
  prints which ones differ and why.
- `test/versions/packets.test.ts` reads recorded requests and responses, and writes each request again: it has to be the same
  bytes. `node scripts/fixtures.ts` makes `test/fixtures`.
- `test/versions/writable.test.ts` writes every other packet on every version, and reads it back.
- `test/handlers` gives each handler a state and a packet. `test/client.test.ts` checks the order of requests, refusals
  and limits against a fake server, with a `ManualClock`.
- `test/e2e` uses every screen on real servers, and asks the server what the player has afterwards. A server runs in
  its own folder with a world of its own; its `server.properties` is put back.

## What differs from the vanilla client

- It sends a request when the one before it has been answered. The vanilla client may send several at once.
- It does not make items whose recipe only the game knows: fireworks, maps, decorated pots, banner copies.
- It has no bundles, and it sends no `mine_block`.
