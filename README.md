# bedrock-protocol-reference

How the Minecraft Bedrock protocol works, one topic at a time: code that does it, documentation of what goes over the wire
and what differs between the versions, and tests that prove both against recordings of the vanilla client and real servers.
It covers the 54 versions of [minecraft-data](https://github.com/PrismarineJS/minecraft-data) from 1.16.201 to 1.26.70, on
[bedrock-protocol](https://github.com/PrismarineJS/bedrock-protocol).

Use it to look up how something is done, or to check that a change of minecraft-data is right on every version.

| Package | |
| --- | --- |
| [`inventory`](packages/inventory) | Item stack requests: moving items, containers, crafting, trading and all workstations. [How it works](packages/inventory/docs/how-it-works.md), [each screen](packages/inventory/docs/screens.md), [versions](packages/inventory/docs/versions.md), [recorded packets](packages/inventory/docs/examples.md) |
| [`world`](packages/world) | Blocks: chunks, sections, the cache, and every packet that changes a block. [How it works](packages/world/docs/how-it-works.md), [versions](packages/world/docs/versions.md) |
| [`core`](packages/core) | What every topic needs: the connection, time in ticks, packets as bytes, types of all packets, and the schemas |
| [`testing`](packages/testing) | Recordings, the choice of fixtures, a fake server, and real ones |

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
| `npm test` | All tests without a server, about 30 seconds. It first checks that the generated documentation is up to date |
| `npm run coverage` | The same tests: fails when a line, a branch or a function of `src` is in none of them |
| `npm run validate` | What a change of minecraft-data fixes and breaks: [how](docs/validate.md) |
| `BEDROCK_SERVERS=<folder> npm run test:e2e` | Real servers: the folder has one for each build, such as `1.21.93.1` |
| `npm run typecheck` | The strictest checks of TypeScript |
| `npm run types` | Makes the packet types again, after a change of minecraft-data |
| `npm run docs` | Makes the version tables and the examples again |

`VERSION=1.26.70` in the environment limits any test to one version.

## More

- [Validate a change of minecraft-data](docs/validate.md)
- [Add a package](docs/new-package.md)

## License

[MIT](LICENSE)
