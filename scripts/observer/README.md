# Bedrock Observer Validation Harness

Tools for validating `minecraft-data` protocol schemas and `bedrock-protocol-reference` client outbound packet parity against real vanilla Minecraft Bedrock client recordings (`bedrock-observer`).

## Scripts

- **Schema decode + byte round-trip scan** (`scan.ts`):
  ```bash
  npm run observer:scan -- D:/git/bedrock-observer/build/fixtures --sample=1
  ```
  Reads `.proxy.bin` recordings across all builds, verifies every packet decodes without error, and re-serializes every packet to confirm byte-for-byte round-trip equality.

- **Physics byte-for-byte replay** (`replay-physics.ts`):
  ```bash
  npm run observer:physics -- --dir=E:/github/bedrock-data-tests/test/fixtures/physics
  npm run observer:physics -- 1.16.201 1.21.43 1.26.51
  ```
  Replays bundled vanilla physics recordings through `Client` + `BedrockPhysicsEngine` + `ManualClock`, verifying every emitted `player_auth_input` packet byte-for-byte against the vanilla client.

- **Interaction packet parity replay** (`replay-interactions.ts`):
  ```bash
  npm run observer:interactions -- D:/git/bedrock-observer/build/fixtures
  ```
  Replays vanilla `ia_place_block` and `ia_break_block` recordings across builds and verifies `Client` emits matching `player_action`, `animate`, `inventory_transaction`, and `player_auth_input.block_action` sequences.
