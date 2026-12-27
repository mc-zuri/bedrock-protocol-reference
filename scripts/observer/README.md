# Bedrock Observer Validation Harness

Tools for validating `minecraft-data` protocol schemas and `bedrock-protocol-reference` client outbound packet parity against real vanilla Minecraft Bedrock client recordings (`bedrock-observer`).

## Scripts

- **Schema decode + byte round-trip scan** (`scan.ts`):
  ```bash
  npm run observer:scan -- D:/git/bedrock-observer/build/fixtures --sample=1
  ```
  Reads `.proxy.bin` recordings across all builds, verifies every packet decodes without error, and re-serializes every packet to confirm byte-for-byte round-trip equality.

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
