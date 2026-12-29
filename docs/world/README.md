# World

The blocks around the player: columns, sections, the cache, every packet that changes a block, digging and placing.

- [How it works](how-it-works.md): the packets and their order
- [What differs between the versions](versions.md)

## Use

```ts
client.world.blockAt({ x: 1, y: -60, z: 2 })       // { name: 'oak_log', states: { pillar_axis: 'y' }, position }; undefined where nothing has come yet
client.world.blockAt({ x: 1, y: -60, z: 2 }, 1)    // the water that it is in
client.world.blockEntityAt({ x: 1, y: -60, z: 2 }) // the text of a sign, the color of a bed

client.world.findBlocks(/_log$/, { distance: 32, count: 5 }) // the same for each, the nearest first
client.world.canSee({ x: 1, y: -60, z: 2 })        // whether no other block hides it
client.world.timeOfDay                             // 6000 at noon; isRaining, difficulty, spawnPoint
client.entities.nearest('cow', 10)                 // { id, entity, distance }, from feet to feet
client.player.position                             // of the feet

client.events.on('healthChange', ({ health }) => { }) // what a tick has changed; it gives the function that stops it
await client.events.next('itemDrop')                // entityDie, playerJoin, screenOpen, blockChange, columnLoad, ...

await client.player.dig({ x: 1, y: -60, z: 2 })     // with what is in the hand; it waits until the block is gone
client.player.select(3)                            // takes the block of that hotbar slot into the hand
await client.player.place({ x: 1, y: -61, z: 2 }, { face: BlockFace.Up }) // on top of that block; gives where the new one is
```

Faces are 0 to 5: down, up, north, south, west, east. The client does not walk: a block has to be in reach.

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
- `test/e2e/world.test.ts`: on every server, one block, many blocks, falling sand, a chest that opens, digging and placing in survival and in creative, and the same columns a second
  time, without and with the cache.

`scripts/world/replay.ts` plays recordings of bedrock-observer and checks the same.

### Import

```sh
RECORD=<folder> BEDROCK_SERVERS=<folder> node --test test/e2e/world.test.ts
npm run import:world -- <the folder of RECORD> <packets that servers have written>
```

The second folder is `out/full` of bedrock-protocol-tests, which lets each server write its packets.
