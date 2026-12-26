# world

The blocks around the player: columns, sections, the cache, and every packet that changes a block. One API for every version from
1.16.201 to 1.26.70, on [bedrock-protocol](https://github.com/PrismarineJS/bedrock-protocol),
[minecraft-data](https://github.com/PrismarineJS/minecraft-data) and
[prismarine-chunk](https://github.com/PrismarineJS/prismarine-chunk). Its tests also check minecraft-data's definitions.

- [How it works](docs/how-it-works.md): the packets and their order
- [What differs between the versions](docs/versions.md)

## Use

```ts
import { connect } from '@bedrock-reference/core'
import { WorldClient } from '@bedrock-reference/world'

const connection = connect({ host: '127.0.0.1', port: 19132, version: '1.21.42', username: 'Tester' })
const world = new WorldClient(connection, '1.21.42')

await world.settled()                              // all packets that have come are handled
world.blockAt({ x: 1, y: -60, z: 2 })              // "oak_log[pillar_axis=y]"; undefined where nothing has come yet
world.blockAt({ x: 1, y: -60, z: 2 }, 1)           // the water that it is in
```

It asks for sections and blobs by itself. `world.errors` has what could not be read.

## How it is made

The client only sends. Everything else is a function of the state, and can be used without a connection:

| | |
| --- | --- |
| `src/state.ts` | All that is known of the world: columns, block entities, open chests, blocks that break or fall, blobs |
| `src/columns.ts` | Reads columns and sections, and lets them wait for their blobs |
| `src/handlers/` | One file for each packet of the server: `(packet, state, context) => Promise<void>` |
| `src/packets/` | One file for each packet to send, made from the state |

It needs the prismarine-chunk of [PR #327](https://github.com/PrismarineJS/prismarine-chunk/pull/327), and the forks of prismarine-block
and prismarine-registry that go with it.

## Tests

`test/fixtures/<version>.json` is what the real server of each version has sent:

| | |
| --- | --- |
| `columns` | A column (`packets`), what has changed in it (`updates`), and the same column when the server sent it again (`again`), also for a client with a cache (`cached`). `blocks` is what the updates have changed |
| `alone` | Packets by themselves: the fewest that have every form |

Every packet is there twice: `params`, as minecraft-data reads it, and `hex`.

- `test/versions/cases.test.ts`: each packet reads as its `params` and writes the same bytes. The column with the updates is the
  same as the one that the server sent afterwards, block by block.
- `test/versions/bytes.test.ts`: bytes worked out by hand.
- `test/versions/writable.test.ts`: what the client asks for can be written on every version.
- `test/e2e/blocks.test.ts`: on every server, one block, many blocks, falling sand, a chest that opens, and the same columns a second
  time, without and with the cache.

`scripts/replay.ts` plays recordings of bedrock-observer and checks the same.

### Import

```sh
RECORD=<folder> BEDROCK_SERVERS=<folder> npm run test:e2e -w packages/world
npm run import -w packages/world -- <the folder of RECORD> <packets that servers have written>
```

The second folder is `out/full` of bedrock-protocol-tests, which lets each server write its packets.
