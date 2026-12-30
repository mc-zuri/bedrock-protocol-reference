# Demo

Plays on a server in the browser, with the client of this repository: Node runs the client, and the page draws what it has and sends the keys.

```sh
npm run demo:setup                               # once: packages, and bedrock-viewer in demo/.viewer
BEDROCK_SERVERS=<folder> npm run demo            # http://localhost:3000, or PORT
```

`BEDROCK_SERVERS` is the folder of the end-to-end tests: one dedicated server in a folder for each build. With `BEDROCK_VIEWER=<folder>`
the demo takes a checkout of [bedrock-viewer](https://github.com/mc-zuri/bedrock-viewer) that is there already, and built, in both commands.

Before the login the page has the server, the version, whether the ids of blocks are hashes, and the blob cache.

| Server | |
| --- | --- |
| Dedicated | One of `BEDROCK_SERVERS`. It gets a new world for each login, and its `server.properties` back when it stops. The player can begin with gear, an elytra, portals, and things to try around it: workstations, a boat, a minecart and animals |
| Internal | Needs no server, and is only to look and walk: a grid with every state of every block, or a world that the proxy has saved |
| Remote | By its address, or found in the local network, over RakNet or NetherNet. Its version is asked for; a dedicated server with NetherNet does not tell it, and then it has to be chosen |
| Realm | By an invite, or one of those that the account may join |

A remote server is joined without an account, or with a Microsoft account when **Sign in** is on: the page shows the code for it, and the
tokens stay in `demo/.profiles`. A NetherNet server at an address has a key of its own, about which the page asks once. **SOCKS5 proxy** goes to a server with RakNet
through such a proxy, also with a login: `socks5://name:password@host:port`. The sign-in itself goes past it.

A **Realm** is joined by the code or link of an invite, or chosen from those of the account. It always takes a sign-in.

**Proxy** puts a relay in front of a dedicated or remote server. It saves each column that comes, with its later changes, to
`demo/worlds/<name>`, and where the player was last. A world is of one version; a login with the same name goes on with it.

| | |
| --- | --- |
| Click, Esc | Takes the mouse to look around, gives it back. When the browser refuses it, the page says why, and the buttons work over the view without it |
| Left button | Hits, and breaks while it is held: the page shows the cracks, and how long it takes |
| Right button | Uses, builds, opens, and gets on; Shift gets off |
| Arrows | Look around |
| W A S D, Space, Shift | Walk, jump, sneak |
| Ctrl or R | Sprint |
| 1 to 9, wheel | Select a slot of the hotbar |
| Q, Ctrl + Q | Drop one, or all, of what is in the hand |
| E | The inventory; it also closes any screen |
| V | First or third person |
| M | The map, and back |
| X | Stops walking to a click |
| P, F3 | The panels for actions and debugging |

A click on a chest or a workstation opens its screen. There the mouse does what it does in the game: a click takes or puts down a stack, the
right button half of it or one, Shift sends it to the other side, a second click gathers, 1 to 9 swap with the hotbar and Q drops. The
creative inventory is beside that of a player in creative.

**Actions** changes the game mode, gives items and sets the player up again, and calls the client's API: craft (`plan` tells the steps and what is missing), smelt, equip, toss, consume, dig, go to and follow the nearest entity of a type.
**Build** puts up what **copy blocks** has kept, or an `.mcstructure` file, turned or as in a mirror, and says how far it is; when it was stopped, the same again goes on.
**Helpers** are up to three more players that join for it, and take what they need from the chests around. **Eat when hungry** does that while nothing else is done. It shows the
result, or the code and the message of the error. Below it is a line for the console of the server. **Debug** has the speed, what the client
could not read, and the last packets.

In **Walk** and **Map** a click on a block goes there with `player.goto`, and its way is drawn: yellow while the search has only got near.
Any key that moves the player stops it. The box beside it has the options of `goto`: sprint, jump over gaps, the highest drop, going
around entities, keeping away from mobs that attack, dropping from a height into water out of a bucket, digging, building with dirt, stone or planks, opening doors, crossing water in a boat, flying in creative, and gliding with an elytra. In Walk the right button turns the camera and the wheel zooms; the map is dragged, and C goes back to the player.

The top of the page has where the player is, how often the server has corrected that, and how many packets could not be read (their
errors are in the tooltip).

## How it works

- `server/session.ts` is one player on one server. `server/feed.ts` tells the page what the client has and what has changed after each tick:
  columns, blocks, entities and the player. `server/map.ts` finds the highest blocks, `server/walks.ts` goes to a click. `server/surroundings.ts` tells it which blocks stop the camera.
- `server/panels.ts` tells the page what is over the view: `hud.ts`, the open screen in `desk.ts`, the last packets in `packets.ts`.
  `server/forms.ts` has the forms of the server and what the page answers.
  `server/hands.ts` does what the mouse does in the world, `server/aiming.ts` tells what the crosshair is on, `server/setups.ts` sets the player up, and `server/tasks.ts` does what the actions panel asks for.
- `server/dedicated.ts`, `server/remote.ts` and `server/worlds/internal.ts` start or find a server; `server/worlds/proxy.ts` goes in front of one,
  and reads what passes with the handlers of `src/state`. `server/lan.ts` searches the local network.
- `web/scene.ts` gives this to prismarine-viewer, whose assets are not in this repository. `web/timeline.ts` draws the player between two ticks.
- `shared/messages.ts` has all messages between them.

Only this computer can open it, unless `HOST` names one of its addresses: `HOST=192.168.1.10 npm run demo` opens it to that network too.
There is no password then: whoever reaches the page plays, starts servers on this computer and uses the account that is signed in. It uses `src/`, and `src/` never uses it.

## Tests

```sh
cd demo
npm run check                                    # types, lint and tests
VERSION=1.26.70 HASHES=1 CACHE=1 WORLD=normal npm run test:browser
VERSION=1.26.70 npm run test:panels
VERSION=1.26.70 SETUPS="gear yard" npm run test:mouse
VERSION=1.26.70 npm run test:build
VERSION=1.26.70 npm run test:screens
VERSION=1.26.70 npm run test:workstations
VERSION=1.26.70 npm run test:forms
SERVER=proxy VERSION=1.26.70 npm run test:servers   # or internal, remote or socks
```

The last seven play in a Chrome without a window, on a real server, and write pictures to `out/demo`.

The camera, the colours of the map and the drawing between ticks follow those of bedrock-demo.
