# Demo

Plays on a server in the browser, with the client of this repository: Node runs the client, and the page draws what it has and sends the keys.

```sh
npm run demo:setup                               # once: packages, and bedrock-viewer in demo/.viewer
BEDROCK_SERVERS=<folder> npm run demo            # http://localhost:3000, or PORT
```

`BEDROCK_SERVERS` is the folder of the end-to-end tests: one dedicated server in a folder for each build. With `BEDROCK_VIEWER=<folder>`
the demo takes a checkout of [bedrock-viewer](https://github.com/mc-zuri/bedrock-viewer) that is there already, and built, in both commands.

Before the login the page has the version, whether the ids of blocks are hashes, the blob cache, the world and the game mode. The server
gets a new world for each login, and its `server.properties` back when it stops.

| | |
| --- | --- |
| Click, Esc | Takes the mouse to look around, gives it back |
| Arrows | Look around |
| W A S D, Space, Shift | Walk, jump, sneak |
| Ctrl or R | Sprint |
| Mouse buttons | Hit and dig, use |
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

**Actions** calls the client's API: craft (`plan` tells the steps and what is missing), smelt, equip, toss, consume, dig and go to. It shows the
result, or the code and the message of the error. Below it is a line for the console of the server. **Debug** has the speed, what the client
could not read, and the last packets.

In **Walk** and **Map** a click on a block goes there with `player.goto`, and its way is drawn: yellow while the search has only got near.
Any key that moves the player stops it. The box beside it has the options of `goto`: sprint, jump over gaps, the highest drop and going
around entities. In Walk the right button turns the camera and the wheel zooms; the map is dragged, and C goes back to the player.

The top of the page has where the player is, how often the server has corrected that, and how many packets could not be read (their
errors are in the tooltip).

## How it works

- `server/session.ts` is one player on one server. `server/feed.ts` tells the page what the client has and what has changed after each tick:
  columns, blocks, entities and the player. `server/map.ts` finds the highest blocks, `server/walks.ts` goes to a click. `server/surroundings.ts` tells it which blocks stop the camera.
- `server/panels.ts` tells the page what is over the view: `hud.ts`, the open screen in `desk.ts`, the last packets in `packets.ts`.
  `server/hands.ts` does what the mouse does in the world, and `server/tasks.ts` what the actions panel asks for.
- `web/scene.ts` gives this to prismarine-viewer, whose assets are not in this repository. `web/timeline.ts` draws the player between two ticks.
- `shared/messages.ts` has all messages between them.

Only this computer can open it. It uses `src/`, and `src/` never uses it.

## Tests

```sh
cd demo
npm run check                                    # types, lint and tests
VERSION=1.26.70 HASHES=1 CACHE=1 WORLD=normal npm run test:browser
VERSION=1.26.70 npm run test:panels
```

The last two play in a Chrome without a window, on a real server, and write pictures to `out/demo`.

The camera, the colours of the map and the drawing between ticks follow those of bedrock-demo.
