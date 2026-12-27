# Long-Term Roadmap

This document turns the findings in [review.md](../../review.md) into a phased, incremental engineering plan serving both goals:

1. **Goal A — `minecraft-data` Protocol & Data Validation:** Prove wire-level correctness across all 54 Bedrock versions (`1.16.201`–`1.26.70`) and catch regressions like [PrismarineJS/minecraft-data#1372](https://github.com/PrismarineJS/minecraft-data/pull/1372) before merge.
2. **Goal B — Fast Headless E2E Framework for Behavior & Resource Packs:** Provide a type-complete, deterministic TypeScript library to spin up Bedrock Dedicated Server (BDS) with custom packs, drive one or more headless players, and assert world/inventory/UI/script/pack behavior in seconds.

Every phase preserves the project's core invariants:
- Native Node 24+ TypeScript execution (`erasableSyntaxOnly: true`).
- Small, single-responsibility files (target ≤ 150 lines in `src/`).
- Co-located unit tests and **100% line/branch/function coverage** in `src/`.
- Deterministic `ManualClock` offline testing alongside real BDS E2E verification.

---

## Phase 1 — Foundation: Tooling, Type Completeness & API Boundaries

**Goal:** Lock in fast feedback loops, eliminate magic numbers, break internal import cycles, and establish a clean public/internal API surface before adding major new domains.

### Deliverables
1. **Modern Tooling**
   - Upgrade `typescript` from `5.9.x` to **TypeScript 7.x** (native Go `tsc`).
   - Add **`oxlint` + `oxlint-tsgolint`** with `.oxlintrc.json`:
     - Enable type-aware rules: `no-floating-promises`, `no-misused-promises`, `switch-exhaustiveness-check`, `no-unnecessary-condition`, `consistent-type-imports`.
     - Enable architectural rules: `import/no-cycle`, `no-restricted-imports` enforcing `protocol -> (none)`, `state -> protocol`, `actions -> state|protocol`, `client/screens -> all`.
   - Add formatter (`oxfmt` or `prettier`) and unified `npm run check` (`lint` + `typecheck` + `docs --check` + `coverage`).
2. **Erasable Enum Objects (`as const`) & Strict Public Types**
   - Create `src/protocol/enums.ts` (or per-domain `enums` files) using the `as const` + companion union pattern:
     - `BlockFace` (`0..5`), `AirFace` (`255`), `BlockLayer` (`0 | 1`)
     - `HotbarSlot` (`0..8`), `PlayerSlot` (`0..35`)
     - `Dimension` (`Overworld: 0, Nether: 1, End: 2`)
     - `BeaconPrimaryEffect` (`1 | 3 | 5 | 8 | 10 | 11`), `BeaconSecondaryEffect` (`0 | BeaconPrimaryEffect`)
     - `EnchantOffer` (`0 | 1 | 2`), `BrewingBottleCount` (`1 | 2 | 3`)
     - `LoadingScreenType` (`0 | 1 | 2`), `ItemStackResult` (`0..67`)
     - `FurnaceProperty`, `BrewingProperty`, `BannerPattern`, `RecipeKind`, `CraftingStation`
     - `VERSIONS = [...] as const` → `BedrockVersion = (typeof VERSIONS)[number]`
   - Update all public & internal signatures (`Client`, `World`, `Interaction`, `Screens`, `BeaconScreen`, `EnchantingScreen`, `BrewingScreen`, codecs, actions) to require these narrow types.
3. **Break `protocol/codecs <-> state` Circular Dependency**
   - Refactor `src/protocol/codecs/*.ts` to accept narrow data shapes instead of full `ClientState`.
   - Move `subchunkRequestForm` into `VersionInfo` (removing repeated `schemaOf()` calls in `subchunk_request.ts`).
   - Fix `docs/inventory/config.ts:78` (`client.act` → `client.stacks.act`).
4. **Public vs. Internal Package Entrypoints**
   - Configure `package.json` `exports`: `.` (public automation API), `./protocol`, `./state`, `./testing`.
   - Split oversized files (`src/protocol/items.ts`, `src/client/client.ts`, `src/state/draft.ts`, `src/protocol/requests.ts`, `src/state/recipes.ts`) into smaller focused units.
   - Add typed error hierarchy (`TimeoutError`, `RequestError`, `CommandFailed`, `ClientEnded`, `ServerError`) and `Symbol.dispose` / `Symbol.asyncDispose` on `Client` (plus `.unref()` on `RealClock`'s interval).

### Exit Criteria
- `npm run check` passes with 0 lint/type errors and 100% coverage.
- Zero circular imports between `src/protocol/`, `src/state/`, `src/actions/`, `src/client/`, `src/screens/`.
- Passing an invalid block face, beacon effect, enchant offer, layer, or version fails `tsc`.

---

## Phase 2 — Tick Loop, Frame Input, Physics & Vanilla Protocol Fidelity

**Goal:** Fix mid-tick packet sends, implement the clean queue → input → physics → systems pipeline, and bring movement/interaction fidelity up to vanilla (and `bedrock-data-tests`).

See detailed spec: [tick-and-input-architecture.md](tick-and-input-architecture.md).

### Deliverables
1. **Input State & Frame/Tick Scheduler**
   - Add `src/state/input.ts` (held keys, edge transitions, camera pitch/yaw/orientation/delta) and `src/client/input.ts` facade.
   - Fix `Interaction.lookAt()` so it updates look/camera state without calling `sendInput()` mid-tick.
   - Extend `Clock` with optional `onFrame` / `ManualClock.frame(dtMs)` for sub-tick camera/key delta simulation while keeping `ManualClock.tick()` zero-overhead.
   - Fix spawn handshake in `Client`: intercept `play_status` (`player_spawn`), send `serverbound_loading_screen` (start/end), `client_camera_aim_assist` (`1.21.70+`), and legacy `move_player` (`< 1.20.50`) in vanilla order.
   - Support `chunkCache?: boolean` option during login (`client_cache_status`).
2. **Vanilla Block Interaction & Chunk Cleanup**
   - Upgrade `clickBlock` codec to emit `start_item_use_on`, `animate (swing_arm)`, `inventory_transaction (click_block)`, and `stop_item_use_on` on `1.19.1+` (adapted from `bedrock-data-tests/src/protocol/codecs/interact.ts`).
   - Gate `player_auth_input` flags by schema + version (`FLAG_SINCE`).
   - Clean up `blockEntities`, `breaking`, and `viewers` when `network_chunk_publisher_update` evicts columns; isolate per-column decode errors in `columns.ts`.
3. **Physics & Movement Topic (`docs/movement/`)**
   - Add handlers: `set_entity_motion`, `update_attributes`, `mob_effect`, `movement_effect`, `respawn`, `play_status`, `mob_equipment`, `player_hotbar`, `set_entity_data`, `set_movement_authority`.
   - Update `start_game` handler to read `spawn` (`1.16.201`), `rotation`, and `movement_authority`.
   - Integrate `prismarine-physics` Bedrock engine behind a clean `PhysicsEngine` adapter interface (`src/client/systems/movement.ts`) with rewind support and client-authority `move_player` fallback.
   - Add optional `walkTo()` pathfinder integration (`mineflayer-pathfinder` adapter, lazy-loaded as in `bedrock-data-tests/src/client/pathfinding.ts`).
   - Add version fixtures, writable tests, byte tests, and e2e movement tests.

### Exit Criteria
- `lookAt()` never sends out-of-band `player_auth_input` or corrupts `player.tick` / digging.
- Bot can walk, jump, sprint, sneak, climb, swim, and handle server move corrections & knockback across tested versions with 0 unwanted rubber-banding.

---

## Phase 3 — Deep `minecraft-data` Protocol & Data Coverage

**Goal:** Make `bedrock-protocol-reference` the authoritative regression suite for `PrismarineJS/minecraft-data` Bedrock PRs (protocol + static data).

### Deliverables
1. **Upgrade `scripts/validate.ts`**
   - Add `--types` flag (or default step) that regenerates `Bedrock.d.ts` against the candidate `minecraft-data` and runs `tsc` to catch breaking type/schema changes.
   - Add schema-invariant test suite (`test/versions/schema.invariants.test.ts`):
     - Verify no broken type references or unreachable switch cases in `protocol.json`.
     - Verify every mapper string used by our codecs exists in the target version's schema (catches protodef silent-0 coercion).
     - Verify `1.26.40+` presence-flag consistency and optional field round-trips.
2. **Static `minecraft-data` Data Table Verification (`test/e2e/data.test.ts` & offline snapshots)**
   - Cross-check `items` (names, stack sizes, durability) against BDS `start_game` / `item_registry` / `item_component`.
   - Cross-check `blocks` & `blockStates` (runtime IDs & hashes) against BDS chunks & `setblock`.
   - Cross-check `blockCollisionShapes` against `prismarine-physics` on live BDS (stairs, slabs, fences, walls, trapdoors, water, ladders, scaffolding).
   - Cross-check `recipes` against `crafting_data`, `biomes` against `biome_definition_list`, `entities` against `available_entity_identifiers`.
3. **New Protocol Topics (with fixtures, byte tests, writable tests, and generated `docs/<topic>/versions.md`)**
   - **Commands & Chat:** `command_request`, `command_output`, `available_commands`, `text`, `set_title`, `toast_request`, `filter_text_packet`.
   - **Resource & Behavior Packs:** `resource_packs_info`, `resource_pack_stack`, `resource_pack_client_response`, `resource_pack_data_info`, `resource_pack_chunk_request`, `resource_pack_chunk_data`, `item_component`, `update_block_properties`.
   - **Forms & NPC UI:** `modal_form_request`, `modal_form_response`, `clientbound_close_form`, `npc_dialogue`, `npc_request`.
   - **Entities & Combat:** `add_player`, `add_item_entity`, `move_entity`, `move_entity_delta`, `entity_event`, `animate_entity`, `sync_entity_property`, `take_item_entity`, `mob_armor_equipment`.
   - **Scoreboards, Camera & Audio/FX:** `set_display_objective`, `set_score`, `remove_objective`, `camera_instruction`, `camera_presets`, `set_hud`, `update_client_input_locks`, `play_sound`, `level_sound_event`, `spawn_particle_effect`.

### Exit Criteria
- Protocol coverage grows from ~31 handlers / 2 topics to 80+ handlers across 6+ topics.
- `npm run validate` validates both wire compatibility and static data consistency across all 54 versions.

---

## Phase 4 — Headless Behavior Pack & Resource Pack E2E Framework

**Goal:** Package the client + BDS orchestration + assertions into a fast, ergonomic automation framework for pack developers and CI pipelines.

See detailed spec: [pack-testing-framework.md](pack-testing-framework.md).

### Deliverables
1. **Isolated BDS Test Server Harness (`src/testing/server/`)**
   - Port isolated instance setup, port allocator/leases, lockfiles, PID cleanup, and `AsyncDisposable` from `bedrock-data-tests/src/server/`.
   - Add first-class **Behavior Pack & Resource Pack mounting**:
     - Copy/symlink packs into `development_behavior_packs/` & `development_resource_packs/` (or world `behavior_packs/` / `resource_packs/`).
     - Auto-generate `world_behavior_packs.json` and `world_resource_packs.json` by parsing each pack's `manifest.json` (`uuid`, `version`).
     - Enable pack experiments (`beta_apis`, custom components, etc.) via `level.dat` / world template or properties.
     - Enable `content-log-file-enabled=true` & `content-log-console-output-enabled=true` and parse BDS content logs into structured warnings/errors (`server.contentErrors`).
2. **Pack-Specific Client Facades**
   - `client.packs` — inspect offered/applied Resource & Behavior Packs, verify manifest UUID/version negotiation, optionally download & verify pack chunk payloads.
   - `client.commands` — `run()` / `must()` with typed `CommandResult` (ported from `bedrock-data-tests`).
   - `client.forms` — wait for and respond to `@minecraft/server-ui` `ActionFormData`, `MessageFormData`, `ModalFormData` (`modal_form_request` / `modal_form_response`).
   - `client.chat` / `client.titles` / `client.scoreboards` / `client.hud` — assert pack feedback messages, actionbars, titles, scoreboard values, and HUD visibility.
   - `client.events` / `client.audio` / `client.particles` — assert custom sounds, particles, camera instructions, entity animations, and `script_message` packets.
   - Custom items & blocks — dynamic registration via `item_component`, `item_registry`, and `start_game.block_properties` so custom `mypack:laser_sword` or `mypack:pedestal` work seamlessly with `world.blockAt()`, `inventory.count()`, `world.dig()`, `world.place()`, and `interaction.useItem()`.
3. **Multi-Bot Arena & Failure Diagnostics**
   - Port spatial lane isolation (`arena.ts`) so multiple tests/bots share one booted BDS instance in parallel (amortizing BDS startup time from ~5s/test to ~5s/suite).
   - Automatic packet ring-buffer capture: on test failure, dump the last N ticks of wire packets + BDS content log to `out/failures/` for instant offline reproduction.

### Exit Criteria
- A full Behavior Pack + Resource Pack E2E test suite (server boot, pack load, zero content-log errors, custom block/item/entity/UI-form/script assertions, multi-bot interaction) runs headlessly in seconds under `node --test` with `await using`.

---

## Migration Map from `E:\github\bedrock-data-tests\src`

| Source in `bedrock-data-tests` | Target in `bedrock-protocol-reference` | Adaptations Required |
| --- | --- | --- |
| `src/physics/engine.ts` + `src/client/systems/movement.ts` | `src/physics/engine.ts` + `src/client/systems/movement.ts` | Split into small files, wrap behind `PhysicsEngine` interface, add unit tests with `ManualClock` (100% coverage) |
| `src/client/pathfinding.ts` | `src/client/navigation.ts` | Keep lazy-loaded optional dependency, use `InputState` rather than mutating raw player fields directly |
| `src/client/commands.ts` + `src/protocol/codecs/command.ts` + `src/state/handlers/command_output.ts` | `src/client/commands.ts` + codec + handler | Use `Client`'s tick-based `until()` (ticks instead of raw ms), add unit + version tests |
| `src/protocol/codecs/interact.ts` | `src/protocol/codecs/inventory_transaction.ts` + `player_action.ts` + `animate.ts` | Use `BlockFace` enum, eliminate `as unknown as` casts, add writable + recorded tests |
| `src/state/handlers/item_component.ts` + `src/client/itemTags.ts` | `src/state/handlers/item_component.ts` + `src/state/item-tags.ts` | Integrate with `ItemCodec` and `recipes.ts` |
| `src/server/*` | `src/testing/server/*` | Add BP/RP mounting, `manifest.json` auto-wiring, content-log parser |
| `src/harness/arena.ts` | `src/testing/arena.ts` | Generalize for arbitrary pack test setups (not just vanilla workstations) |
| `src/domain/result.ts` | `src/errors.ts` | Keep concise, exported from `.` |
| `src/protocol/schema.ts` (`fitted`) | `src/protocol/fit.ts` (optional) | Evaluate if static typed codecs suffice or if `fitted()` simplifies cross-version 32/64-bit fields |
