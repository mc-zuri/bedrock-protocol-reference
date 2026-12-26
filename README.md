# bedrock-inventory-client

A minimal Minecraft Bedrock client for everything that goes through item stack requests: moving items, containers,
crafting, trading and the workstations. One API for every version from 1.16.201 to 1.26.70, on
[bedrock-protocol](https://github.com/PrismarineJS/bedrock-protocol) and
[minecraft-data](https://github.com/PrismarineJS/minecraft-data). Its tests also check minecraft-data's definitions.

Node 24 or newer runs the TypeScript as it is.

```sh
git submodule update --init
npm install
npm run setup
```

## Use

```ts
import { InventoryClient, anvil, craft, own } from 'bedrock-inventory-client'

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
`client.request(draft => …)` builds any other request.

- Requests go one at a time. Each waits for its answer, as the next one needs the stack ids in it. Their ids are
  negative and go down by 2, as the vanilla client's do.
- A refused request throws a `RequestError` with the server's reason, and leaves the inventory as it was.
- An item can be picked up between two requests. If it lands in the slot that a request was going to use, the server
  refuses that request.

## What a server expects

- A click on a block has the block's runtime id and the held item. The server answers a wrong id with the right one, and
  the client clicks again.
- Before 1.19 a `player_action` `interact_block` goes with the click. Without it only chests, shulker boxes, crafting
  tables and entities open.
- From 1.21.20 the client has to send `serverbound_loading_screen` 1 and 2 after it has spawned.
- `player_auth_input` goes out every tick.
- What the player picks up comes in an `inventory_transaction`, not in an `inventory_slot`.

`src/version.ts` reads the differences between the versions' packets from their schemas.

## Tests

```sh
npm test                                                     # recorded packets, without a server
BEDROCK_SERVERS=E:/bedrock-servers npm run test:e2e          # real servers, a folder for each version
BEDROCK_SERVERS=… VERSION=1.26.70 ONLY=anvil npm run test:e2e
```

- `test/packets.test.ts` reads recorded requests and responses of the vanilla client, and writes each request again: it
  has to be the same bytes. `test/fixtures` has one of each shape for each version; `npm run fixtures` makes them from
  bedrock-observer recordings.
- `test/requests.test.ts` checks request ids and the order of requests, without a server.
- `test/e2e` uses every screen on real servers, and asks the server what the player has afterwards. A server runs in
  its own folder with a world of its own; its `server.properties` is put back.

To test another minecraft-data, check it out in `deps/minecraft-data`, run `npm run setup`, then the tests.
