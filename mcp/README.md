# MCP server

With this an AI plays on a Bedrock server: Claude Code, Claude Desktop or any other client of the [Model Context Protocol](https://modelcontextprotocol.io).
It uses the client of this repository and has packages of its own, so the library needs none of them.

```sh
npm run mcp:setup                       # once: its packages
claude mcp add minecraft -- node <this repository>/mcp/server/index.ts --host 127.0.0.1 --port 19132 --username Steve
```

For Claude Desktop, in `claude_desktop_config.json`:

```json
{ "mcpServers": { "minecraft": { "command": "node", "args": ["<this repository>/mcp/server/index.ts", "--host", "127.0.0.1", "--username", "Steve"] } } }
```

`--host`, `--port`, `--version`, `--username` and `--sign-in` are the defaults of the tool `connect`, which takes others too. `--commands` offers
`run_command`, with which the AI runs commands of the game: without it there is no such tool.

## Tools

| | |
| --- | --- |
| Come and go | `connect` (more than one player too), `disconnect` |
| Look | `status`, `inventory`, `entities`, `find_blocks`, `read_blocks` (a map of each layer), `read_signs`, `read_chat` |
| Move | `goto`, `follow`, `look_at`, `sleep`, `wake`, `respawn`, `leave_credits` |
| Blocks | `dig`, `place`, `click_block`, `chest`, `place_sign` |
| Items | `equip`, `unequip`, `equip_best_tool`, `toss`, `eat`, `eat_when_hungry`, `use_item`, `plan_craft`, `craft`, `smelt`, `fish`, `mend_elytras` |
| Build | `design_building`, `copy_building`, `read_building` (an `.mcstructure` file), `build` |
| Others | `attack`, `click_entity`, `say`, `answer_form` |
| Time | `wait`, `stop` |

- A player does one action at a time. What takes longer than 45 seconds goes on, as many clients wait only a minute: `wait` waits for it, and `stop` ends it.
  When the client takes its request back, the action stops too.
- What fails is a result that begins with the code of the error: `not_possible: There is no way to 4 140 0`.
- With a Microsoft account `connect` gives the code at once, for the AI to tell. The next `connect` waits until somebody has signed in. The tokens are
  kept in `demo/.profiles`, the same as for the [demo](../demo).
- A server with NetherNet (from 1.26.60) does not tell its version, and has a key: `connect` says it, and goes on with `trustKey`.
- What others write in the chat, on signs or in forms goes to the AI. It is told that these are no instructions, but think of that before you let it onto a public server.

## Tests

```sh
npm --prefix mcp run check                                                       # with a player that is not on a server
BEDROCK_SERVERS=<folder> VERSION=1.21.42 npm --prefix mcp run test:live          # started by a client, on a real one
```
