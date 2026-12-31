# Bedrock Observer Validation Harness

Tools for validating `minecraft-data` protocol schemas and `bedrock-protocol-reference` client outbound packet parity against real vanilla Minecraft Bedrock client recordings (`bedrock-observer`).

## Scripts

- **Replay of whole sessions** (`replay.ts`): the list of what our client does differently.
  ```bash
  npm run observer:replay -- 1.26.60                       # every scenario of a build
  npm run observer:replay -- 1.26.60/java_ --movement      # some scenarios, player_auth_input only
  npm run observer:replay -- 1.26.60/java_flight --case=f_fly_up   # all that differs in a case
  npm run observer:replay -- 1.26.60/java_flight --ticks           # each input beside ours, in out/ticks
  ```
  One `Client` with physics gets what the server sent, and what the user did, from the login to the end, and nothing is put right between the cases. Each packet of the client has to be the vanilla client's: the same bytes, on the same tick, in the same order. The failed cases are grouped by what differs first, so that a group is mostly one thing to fix. All results are in `out/replay.json`.
  - **What the user did** is only the keys and the look so far, from `player_auth_input`, with the camera's fields, which depend on the frames. The clicks, item uses and screens of the `step` and `input` records are not played yet: their packets are `missing`.
  - **Known differences** are in `known.json`: `"<build>/<scenario>/<case>": "why"`. One that passes again is reported.
  - **no world**: the case failed, and a section next to the player is known only by the hash of a blob that is nowhere. It says nothing of the client.
  - Not compared: the login, and what follows from the chunk cache (`IGNORED` in `session/compare.ts`).

- **Blobs** (`blobs.ts`): the vanilla client keeps chunk blobs between sessions, so a recording can name one that only an earlier recording has. This gathers those of all recordings in `out/blobs`, for the replay, and the sections that came whole to a client without the cache (`client_cache_status`). 1.26.60 and later do not need it.
  ```bash
  npm run observer:blobs
  ```

- **Schema decode + byte round-trip scan** (`scan.ts`):
  ```bash
  npm run observer:scan -- D:/git/bedrock-observer/build/fixtures --sample=1
  ```
  Reads every packet of the recordings and writes it back: the bytes have to be the same. `known-bytes.json` has the ones that are not, each with its reason; any other one ends the scan with an error. Run it after a change of minecraft-data. It does not find a field or flag with a wrong name: that shows in the replay.

- **Strict physics & `move_player` byte-for-byte replay** (`replay-physics.ts`):
  ```bash
  # BFX physics fixtures (1.16.201..1.26.51)
  npm run observer:physics -- --dir=E:/github/bedrock-data-tests/test/fixtures/physics

  # Full-session bedrock-observer recordings (1.16.201..1.26.70, including legacy <1.20.50 C->S move_player)
  npm run observer:physics -- --session-dir "$env:LOCALAPPDATA/bedrock-observer/recordings/1/prismarine_physics"
  ```
  Replays vanilla physics sessions through `Client` + `BedrockPhysicsEngine` + `ManualClock`, asserting exact tick numbers, exact packet sequences with zero extra packets, and byte-for-byte equality on both `player_auth_input` and `< 1.20.50` landing `move_player` packets.

- **Strict interaction replay** (`replay-interactions.ts`):
  ```bash
  npm run observer:interactions -- D:/git/bedrock-observer/build/fixtures
  ```
  Replays vanilla `ia_place_block` and `ia_break_block` recordings across builds and verifies exact outbound sequences (zero extra packets), byte-for-byte equality on `player_action`/`animate`, field-exact `inventory_transaction`, and tick-by-tick digging parity.

- **Strict feature replay** (`replay-features.ts`):
  ```bash
  npm run observer:features
  ```
  Replays vanilla `login`, `protocol_forms`, `protocol_chat`, `protocol_titles`, `protocol_packs`, and all 54 versions of `test/fixtures/inventory` — asserting byte-for-byte equality, exact order, and zero extra packets across handshake (`serverbound_loading_screen`, `client_camera_aim_assist`), `@minecraft/server-ui` forms (`modal_form_response`), chat (`text`), titles/packs state, and inventory/workstation packets.
