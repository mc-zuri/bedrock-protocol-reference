# World

The blocks around the player: columns, sections, the cache, and every packet that changes a block.

- [How it works](how-it-works.md): the packets and their order
- [What differs between the versions](versions.md)

## Use

```ts
client.world.blockAt({ x: 1, y: -60, z: 2 })       // "oak_log[pillar_axis=y]"; undefined where nothing has come yet
client.world.blockAt({ x: 1, y: -60, z: 2 }, 1)    // the water that it is in
client.world.blockEntityAt({ x: 1, y: -60, z: 2 }) // the text of a sign, the color of a bed
```

The client asks for sections and blobs by itself, in `src/client/systems/chunks.ts`. `src/state/world.ts` has what is known of the
world, and `src/state/columns.ts` reads columns and sections, and lets them wait for their blobs.

It needs the prismarine-chunk of [PR #327](https://github.com/PrismarineJS/prismarine-chunk/pull/327), and the forks of prismarine-block
and prismarine-registry that go with it.

## Tests

`test/fixtures/world/<version>.json` is what the real server of each version has sent:

| | |
| --- | --- |
| `columns` | A column (`packets`), what has changed in it (`updates`), and the same column when the server sent it again (`again`), also for a client with a cache (`cached`). `blocks` is what the updates have changed |
| `alone` | Packets by themselves: the fewest that have every form |

Every packet is there twice: `params`, as minecraft-data reads it, and `hex`.

- `test/versions/world.cases.test.ts`: each packet reads as its `params` and writes the same bytes. The column with the updates is the
  same as the one that the server sent afterwards, block by block.
- `test/versions/world.bytes.test.ts`: bytes worked out by hand.
- `test/versions/world.writable.test.ts`: what the client asks for can be written on every version.
- `test/e2e/world.test.ts`: on every server, one block, many blocks, falling sand, a chest that opens, and the same columns a second
  time, without and with the cache.

`scripts/world/replay.ts` plays recordings of bedrock-observer and checks the same.

### Import

```sh
RECORD=<folder> BEDROCK_SERVERS=<folder> node --test test/e2e/world.test.ts
npm run import:world -- <the folder of RECORD> <packets that servers have written>
```

The second folder is `out/full` of bedrock-protocol-tests, which lets each server write its packets.
