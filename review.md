# Codebase Review & Improvement Analysis (`610ec67`)

> Scope: `D:\git\bedrock-protocol-reference` reviewed against `E:\github\bedrock-data-tests\src` with two long-term goals:
> 1. **Primary goal:** Thoroughly validate `minecraft-data` Bedrock protocol schemas and static data across all 54 supported versions (`1.16.201`–`1.26.70`), catching PR-level regressions like [PrismarineJS/minecraft-data#1372](https://github.com/PrismarineJS/minecraft-data/pull/1372).
> 2. **Secondary goal:** Evolve into a fast, deterministic, headless E2E automation framework/library for testing Minecraft Bedrock Behavior Packs (BP) and Resource Packs (RP).
>
> Companion long-term design documents:
> - [docs/plan/roadmap.md](docs/plan/roadmap.md) — Phased implementation plan & migration map from `bedrock-data-tests`
> - [docs/plan/tick-and-input-architecture.md](docs/plan/tick-and-input-architecture.md) — Packet queue, 50 ms simulation tick, frame tick, hardware input & physics design
> - [docs/plan/pack-testing-framework.md](docs/plan/pack-testing-framework.md) — Headless Behavior Pack & Resource Pack E2E framework architecture

---

## 1. Executive Summary

`bedrock-protocol-reference` has an exceptionally clean foundation:
- **Strict, zero-build TypeScript** running natively on Node 24+ (`erasableSyntaxOnly`, `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `noPropertyAccessFromIndexSignature`, `skipLibCheck: false`) with only ~10 type assertions across all of `src/`.
- **Small, unit-testable modules**: every file in `src/` is ≤ 201 lines (most < 100 lines), with co-located `*.test.ts` files and an enforced **100% line/branch/function coverage** gate (`scripts/coverage.ts`).
- **Deterministic tick clock (`Clock` / `ManualClock`)** and pure state reducers (`src/state/handlers/`), meaning offline tests run with zero real sleeps.
- **Strong protocol validation workflow**: `npm run validate` diffs two `minecraft-data` revisions across all 54 versions using recorded exchanges, writable round-trips, and hand-worked wire-byte tests.

However, to scale both as a **comprehensive `minecraft-data` validator** (currently covering 2 topics and ~31 of 259 packets in `1.26.70`, and 0 non-protocol data tables) and as a **headless BP/RP automation library**, eight concrete areas need work:

1. **Subtle runtime & protocol bugs** (notably `Interaction.lookAt()` sending `player_auth_input` mid-tick, incomplete spawn handshake, `start_game` / `subchunk_request` / `interact` version quirks, and evicted-chunk state leaks).
2. **Tick, frame, hardware input, and physics architecture** (no physics/movement simulation, no input buffer/latch, no frame-tick separation for camera/key deltas).
3. **Public vs. Internal API separation** (`src/index.ts` and `Client` mix consumer automation API with internal mutable state, raw packet sending, and protocol internals).
4. **Type completeness & magic numbers** (raw `number` and loose `string` parameters for finite protocol domains like block faces, layers, hotbar slots, beacon effects, enchanting offers, brewing bottles, dimensions, and result codes).
5. **Small-file & testability pressure points** (a few core files at 150–201 lines combine multiple concerns that should be split before growth).
6. **Tooling gaps** (TypeScript 5.9 instead of 7.x native, no linter/type-aware linter like `oxlint` + `tsgolint`, no formatter, no typecheck step in `validate`).
7. **Protocol & `minecraft-data` test coverage gaps** (only inventory & world packets; no static data table verification against BDS; missing vanilla interaction packets like `start_item_use_on`/`animate`).
8. **Behavior/Resource Pack E2E prerequisites** (pack handshake, BDS pack/experiment/content-log runner, commands, forms/UI, custom components, entities, chat/scoreboards, `AsyncDisposable`).

---

## 2. Bugs & Correctness Issues Found

### 2.1 High Priority

| Location | Issue | Impact & Fix |
| --- | --- | --- |
| `src/client/interaction.ts:17-21`, `src/client/systems/input.ts:10-21` | `lookAt()` directly invokes `sendInput(this.client)` **outside** the 50 ms tick loop. | Increments `player.tick++` mid-tick, advances `player.digging` state prematurely, clears `player.teleported = false`, and emits out-of-band `player_auth_input` packets. **Fix:** Update camera/look state in an input buffer only; let the tick pipeline emit `player_auth_input` (see [tick-and-input-architecture.md](docs/plan/tick-and-input-architecture.md)). |
| `src/client/client.ts:164-169` | `enter()` hooks `bedrock-protocol`'s `spawn` event (which fires *after* `set_local_player_as_initialized`) and omits `client_camera_aim_assist` (`1.21.70+`) and legacy `move_player` (`< 1.20.50`). | Compare `bedrock-data-tests/src/client/BedrockClient.ts:232-246` & `systems/movement.ts:36-38`: vanilla intercepts `play_status` (`player_spawn`), sends `serverbound_loading_screen` (start=1), `client_camera_aim_assist` (`clear`), `serverbound_loading_screen` (end=2), and `< 1.20.50` initial `move_player` **before** initialization completes. |
| `src/protocol/codecs/player_auth_input.ts:20-23` | Sends `block_breaking_delay_enabled` and `vertical_collision` unconditionally on all versions. | Pre-`1.21.0` / pre-`1.21.30` vanilla clients did not set these flags (and pre-`1.21.0` schemas may silently drop or mismatch them). Gate flags via schema capability + version threshold as in `bedrock-data-tests/src/client/systems/movement.ts:74-83`. |
| `src/protocol/codecs/inventory_transaction.ts:12-14`, `src/client/interaction.ts:24-30` | `clickBlock` does not send `player_action` (`start_item_use_on`), `animate` (`swing_arm`), or `stop_item_use_on` on `1.19.1+`. | Compare `bedrock-data-tests/src/protocol/codecs/interact.ts:100-125`. Vanilla sends `start_item_use_on` → `swing_arm` → `inventory_transaction (click_block)` → `stop_item_use_on`. Missing these can break Behavior Pack Script API events (`itemUseOn`, interaction animations) and strict anti-cheat/server checks. |

### 2.2 Medium Priority

| Location | Issue | Impact & Fix |
| --- | --- | --- |
| `src/state/handlers/start_game.ts:15` | Only reads `packet.player_position`; does not fall back to `spawn` (1.16.201), does not record initial `rotation`, and does not record `movement_authority`. | Needed as soon as movement/physics or `1.16.201` spawn checks are enabled (compare `bedrock-data-tests/src/state/handlers/start_game.ts:12-19`). |
| `src/state/handlers/network_chunk_publisher_update.ts:4-10` | Evicts `world.columns` and `world.air` outside chunk radius, but leaves `world.blockEntities`, `world.breaking`, and `world.viewers` entries behind. | Memory leak and stale block-entity / chest-viewer / breaking state during long-running E2E sessions or teleports. Evict entries whose `(x >> 4, z >> 4)` matches deleted columns. |
| `src/protocol/codecs/subchunk_request.ts:6-9` | Calls `schemaOf(version).protocol < 486` on every call instead of using `VersionInfo`. | Violates `docs/add-a-packet.md` rule ("read from the schema where it shows there, and named in one place") and repeats schema lookup per chunk request. Derive `subchunkRequestForm: 'none' \| 'single' \| 'offsets' \| 'coords'` once in `versionInfo()`. |
| `src/protocol/codecs/interact.ts:4` | `target_runtime_entity_id: Number(id)` converts `bigint` unconditionally. | Loses precision if runtime ID > `2^53 - 1` and ignores schema width. Use `runtimeId()` or schema-driven `fitted()` (like `bedrock-data-tests/src/protocol/schema.ts:88-100`). |
| `src/state/columns.ts:44` | `column.networkDecodeNoCache(...)` is not guarded by `try/catch` or `reading()`, unlike `networkDecode` and `networkDecodeSubChunkNoCache`. | If a malformed column payload throws synchronously during `client_cache_miss_response` or `level_chunk`, it bubbles out of the handler (caught by `applyPacket`, aborting remaining `world.waiting` items in `client_cache_miss_response.ts:8`). Guard per-column decode so one bad chunk does not drop other queued chunks. |
| `src/client/client.ts` | `Client` does not implement `Symbol.dispose` / `Symbol.asyncDispose`, and `RealClock`'s `setInterval` is not `.unref()`ed. | A leaked `Client` in a failing test keeps the Node process hanging indefinitely. Implement `[Symbol.dispose]()` / `[Symbol.asyncDispose]()` and call `timer.unref()` (matching `bedrock-data-tests/src/client/BedrockClient.ts:115`). |
| `src/state/recipes.ts:80-100` | Item tags are hardcoded via regexes (`TAGS`) and `item_component` packets from the server are ignored. | Works for vanilla recipes, but breaks on custom Behavior Pack items with custom `minecraft:tags` / `item_component` definitions. Combine server-sent `item_component` tags (as in `bedrock-data-tests/src/state/handlers/item_component.ts`) with vanilla fallback tags. |

---

## 3. Comparison: `bedrock-protocol-reference` vs `bedrock-data-tests`

Both repositories share the same architectural DNA (queued packets → tick → handlers → systems → screens), but each has strengths the other lacks. Merging the best of `bedrock-data-tests` into `bedrock-protocol-reference` gives the cleanest long-term architecture:

| Capability | `bedrock-protocol-reference` | `bedrock-data-tests` | Recommendation |
| --- | --- | --- | --- |
| **Offline tests & coverage** | 100% line/branch/function coverage, co-located `*.test.ts`, `ManualClock`, byte tests, `npm run validate` PR diffing | Mostly live BDS integration tests, no unit coverage gate | **Keep** `bedrock-protocol-reference`'s testing & coverage discipline as a hard invariant. |
| **File size & modularity** | Very small files (max 201 lines), clean pure handlers | Several large files (`screen.ts` 19 KB, `crafting.ts` 16 KB, `stackRequest.ts` 20 KB, `world.ts` 14 KB) | **Keep** small-file rule (target ≤ 150 lines/file in `src/`). |
| **Type cleanliness** | Strict TS, ~10 casts in `src/`, generated merged `Bedrock.d.ts` | More `as unknown as` casts in codecs, runtime `fitted()` coercion | **Keep** strict static types; selectively adopt `fitted()` only at the raw wire boundary if needed for cross-version width normalization. |
| **Physics & Movement** | None (client stands still) | Full `prismarine-physics` Bedrock engine, rewind session, `movementTick`, `move_player` client-auth fallback, `mineflayer-pathfinder` | **Adopt** as an optional/pluggable system over a clean `InputState` + `PhysicsAdapter` boundary. |
| **Commands & Server Ops** | Only via server stdin in `test/support/server.ts` | Client-side `command_request` / `command_output` with UUID correlation + structured `CommandResult` / `CommandFailed` | **Adopt** into `src/client/commands.ts` + `src/state/handlers/command_output.ts`. |
| **Item Components & Tags** | Regex-only `TAGS` table | `item_component` handler + `itemTags.ts` fallback | **Adopt** `item_component` handler (critical for Behavior Packs). |
| **Block Interactions** | Basic `click_block` + pre-1.19 `interact_block` | Full vanilla sequence: `start_item_use_on`, `animate (swing_arm)`, `click_block`, `stop_item_use_on` | **Adopt** full vanilla press/release sequence. |
| **Server Runner & E2E Harness** | Modifies `server.properties` in-place in `BEDROCK_SERVERS` with backup/restore | Isolated per-instance directory, port allocation + locks, PID cleanup, auto-install, `AsyncDisposable`, multi-bot `arena.ts` lanes | **Adopt** isolated instance + port leasing + `AsyncDisposable` + pack-loading support in a dedicated testing/harness layer. |
| **Error Hierarchy** | `TimeoutError`, `RequestError` | `TimeoutError`, `ServerError`, `StackRequestRejected`, `CommandFailed`, `ClientEnded`, `StationError` | **Adopt** typed error hierarchy with structured diagnostic fields. |

---

## 4. Public vs. Internal API Separation

### Current State
- `package.json` exposes a single entrypoint: `"." : "./src/index.ts"`.
- `src/index.ts` mixes consumer API (`Client`, `own`, `CURSOR`, `OFFHAND`, `RequestError`) with low-level/internal primitives (`ClientState`, `Wire`, `MCProtocol`, `PacketsIn`, `PacketsOut`).
- `Client` publicly exposes mutable `state`, raw `send()`, `step()`, `addSystem()`, `clock`, `stacks`, and `interaction` on the same flat object, making it easy for users/tests to mutate internal state directly and hard to evolve internal representations without breaking consumers.

### Recommended Package Export Map & Layering

Split exports into explicit entrypoints in `package.json` (still zero-build TypeScript, or compiled `.d.ts`/`.js` later if published to npm):

```json
{
  "exports": {
    ".": "./src/index.ts",
    "./protocol": "./src/protocol/index.ts",
    "./state": "./src/state/index.ts",
    "./testing": "./src/testing/index.ts"
  }
}
```

| Entrypoint | Audience | Contents | Stability Contract |
| --- | --- | --- | --- |
| `.` (Public Client API) | Automation & E2E test authors | `Client`, `ClientOptions`, `ClientLimits`, `Clock`, `ManualClock`, `RealClock`, typed facades (`world`, `inventory`, `screens`, `interaction`, `input`, `commands`, `chat`, `forms`, `entities`), domain enums/unions (`BlockFace`, `BlockLayer`, `HotbarSlot`, `BeaconEffect`, `EnchantOffer`, `Dimension`, `BedrockVersion`, `ItemStackResult`), read-only state snapshots, `ScreenKind`/`ScreenOf`, `Place`/`Item`/`Match`/`Stack`/`Recipe`, typed errors (`TimeoutError`, `RequestError`, `CommandFailed`, `ClientEnded`) | Strictly typed, semver-stable, no raw `ClientState` mutation required. |
| `./protocol` (Protocol API) | `minecraft-data` validators, packet tools | `Wire`, `versionInfo`, `schemaOf`, `ItemCodec`, `writeRequests`, `readRequests`, `readResponses`, `codecs/*`, `VERSIONS`, `MCProtocol`, `PacketIn`, `PacketOut`, `AnyPacket`, `AREA_OF`, `SCREEN_AREA` | Version-aware wire & schema layer. |
| `./state` (Pure State / Replay API) | Unit tests, offline recording replay, custom bots | `ClientState`, `createState`, `createGlobals`, `applyPacket`, `handlers`, `Draft`, `accept`, `draftOf`, `actions` | Pure functional core; zero I/O, zero timers. |
| `./testing` (Harness API) | Pack E2E test suites & CI | `FakeConnection`, `FakeServer`, `BdsServer` / `startServer` (with BP/RP injection), `Arena` / multi-bot helpers, assertion helpers, failure packet recorder | Opt-in test infrastructure. |

**Inside `Client`:**
- Keep low-level escape hatches cleanly grouped (e.g., `client.raw` or `client.protocol` for `send()`, `state`, `addSystem()`, `step()`, or keep `client.state` typed as `DeepReadonly<ClientState>` on the public facade while internal facades hold an internal reference via a symbol or internal context object `ClientContext`).
- Enforce import boundaries with `oxlint` (`no-restricted-imports`):
  - `src/state/` and `src/actions/` must **never** import from `src/client/` or `src/screens/`.
  - `src/protocol/` must **never** import from `src/client/`, `src/screens/`, or `src/state/` (note: right now several files in `src/protocol/codecs/` import `type { ClientState }` and `own()` from `src/state/`! Extracting minimal input parameter interfaces into `src/protocol/codecs/` eliminates this circular dependency `state <-> protocol`).

> **Hidden Circular Dependency Found:**
> `src/state/state.ts` imports `src/protocol/*`, while `src/protocol/codecs/*.ts` (`digging.ts`, `interact.ts`, `inventory_transaction.ts`, `mob_equipment.ts`, `player_action.ts`, `player_auth_input.ts`) import `src/state/state.ts`, `src/state/player.ts`, and `src/state/inventory.ts`!
> Making codecs accept narrow plain-data inputs (e.g., `DiggingInput`, `HeldItemInput`) instead of full `ClientState` breaks the `protocol <-> state` cycle and makes codecs even easier to unit test in isolation.

---

## 5. Type Completeness & Enum Strategy

### 5.1 Enums Under `erasableSyntaxOnly: true`

`tsconfig.json` enables `"erasableSyntaxOnly": true` so Node 24/26 executes `.ts` directly via native type stripping with zero build step. Standard TypeScript `enum Foo { A = 0 }` emits runtime IIFE code and is **rejected** by `erasableSyntaxOnly` and Node's default type-stripping mode.

**Recommended Pattern — Erasable Const-Object Enums (`as const` + companion union type):**

```ts
export const BlockFace = {
  Down: 0,
  Up: 1,
  North: 2,
  South: 3,
  West: 4,
  East: 5,
} as const
export type BlockFace = (typeof BlockFace)[keyof typeof BlockFace] // 0 | 1 | 2 | 3 | 4 | 5
```

Why this is optimal here:
- **100% `erasableSyntaxOnly` and Node native TS compatible** (no build step, no `--experimental-transform-types`).
- **Same ergonomic call-site syntax as `enum`**: callers can write `BlockFace.Up` OR literal `1`, and TypeScript rejects `6`, `-1`, or arbitrary `number` at compile time.
- **Exhaustive `Record<BlockFace, Vec3>`** indexing works without `noUncheckedIndexedAccess` returning `undefined` (eliminating runtime checks like `if (!direction) throw ...` in `src/client/look.ts:7`!).
- **Tree-shakeable & inspectable** (`Object.values(BlockFace)` gives the valid values with no TS reverse-mapping pitfalls).

*(Alternative: if the project ever adds a build step for npm distribution and drops `erasableSyntaxOnly`, TypeScript `enum` becomes possible, but `as const` objects remain strictly superior in JS/TS interoperability and zero-overhead Node execution.)*

### 5.2 Complete Audit of Magic Numbers & Loose Strings to Replace

| Domain | Current Type & Locations | Proposed Type / Enum Object | Compile-Time Bugs Prevented |
| --- | --- | --- | --- |
| **Block face** | `face = 1` (`number`) in `Client.openBlock`, `Screens.openBlock`, `Interaction.clickBlock`, `World.dig`, `World.place`, `look.ts` (`directionOf`, `middleOf`), `Digging.face`, `BlockAction.face`, `clickBlock`, `breakBlock`, `interactBlock` | `BlockFace` (`0 \| 1 \| 2 \| 3 \| 4 \| 5`: `Down..East`) + `ClickFace = BlockFace \| typeof AirFace` (`255`) for internal `clickAir` | Passing invalid face `6` or `-1`; removes dead-branch throws in `directionOf()`. |
| **Block layer** | `layer = 0` (`number`) in `World.blockAt`, `World.runtimeIdAt`, `setBlock`, `runtimeIdAt` | `BlockLayer` (`Normal: 0, Liquid: 1` → `0 \| 1`) | Passing invalid layer `2` or mistaking `layer` for a coordinate. |
| **Hotbar slot** | `slot: number` in `Interaction.select`, `selectSlot`, `PlayerState.selected`, `Action` (`mine_block.hotbarSlot`) | `HotbarSlot` (`0 \| 1 \| 2 \| 3 \| 4 \| 5 \| 6 \| 7 \| 8`) | Selecting slot `9` or `-1`. |
| **Player inventory slot** | `own(slot: number)` in `src/state/inventory.ts` | `PlayerSlot` (`0 \| 1 \| ... \| 35`, split into `HotbarSlot` `0..8` and `MainInventorySlot` `9..35`) | Accessing out-of-range slot `36` or `-1`. |
| **Beacon effects** | `primary: number, secondary?: number` in `BeaconScreen.pay`, `payBeacon`, `Action` (`beacon_payment`) | `BeaconPrimaryEffect` (`Speed: 1, Haste: 3, Strength: 5, JumpBoost: 8, Regeneration: 10, Resistance: 11`) & `BeaconSecondaryEffect` (`None: 0 \| BeaconPrimaryEffect`) | Passing invalid mob effect IDs (e.g., `2` Slowness) that BDS rejects. |
| **Enchanting offer** | `offer?: number` in `EnchantingScreen.enchant`, `enchantItem` | `EnchantOffer` (`Top: 0, Middle: 1, Bottom: 2` → `0 \| 1 \| 2`) | Requesting offer `3` or `-1` (currently fails only at runtime timeout). |
| **Brewing bottle count** | `bottles?: number` in `BrewingScreen.brew` | `BrewingBottleCount` (`1 \| 2 \| 3`) | Passing `0` or `4` (silently truncated by `.slice(0, bottles)`). |
| **Dimension** | `dimension: number` in `WorldState`, `Wanted`, `start_game.ts`, `change_dimension.ts`, `columns.ts` (`SECTIONS`) | `Dimension` (`Overworld: 0, Nether: 1, End: 2` → `0 \| 1 \| 2`) | Arbitrary dimension numbers; makes `SECTIONS` total/checked. |
| **ItemStack response status** | `status: number` in `Response`, `RequestError`, `protocol/results.ts` | `ItemStackResult` (`Success: 0, Error: 1, ...` up to `ScreenStackError: 67`) + `number` fallback only at raw wire decode if unknown | Magic `status !== 0` checks become `status !== ItemStackResult.Success`; typed error handling in tests. |
| **Loading screen type** | `{ type: 1 }, { type: 2 }` in `serverbound_loading_screen.ts` | `LoadingScreenType` (`Unknown: 0, Start: 1, End: 2`) | Self-documenting wire protocol. |
| **Bedrock version** | `VERSIONS: readonly string[]`, `version: string` in `Client`, `ConnectionOptions`, `Wire`, `schemaOf`, `versionInfo` | `VERSIONS = [...] as const`, `BedrockVersion = (typeof VERSIONS)[number]` | Typos like `'1.21.40'` instead of `'1.21.42'` caught at compile time! |
| **Container property data** | `Window.data: Record<number, number>` in `src/state/screen.ts` | Typed property ID enums per workstation (`FurnaceProperty`: `TickCount: 0, LitTime: 1, LitDuration: 2, StoredXp: 3, FuelAux: 4`; `BrewingProperty`: `BrewTime: 0, FuelAmount: 1, FuelTotal: 2`) | Eliminates magic property indices when asserting furnace/brewing progress in tests. |
| **Loom banner patterns** | `pattern: string` in `LoomScreen.weave`, `applyPattern` | `BannerPattern` union of vanilla pattern codes (`'bo' \| 'bs' \| 'ts' \| ...`) with `(string & {})` escape hatch if custom RP patterns exist | Autocomplete + typo detection while allowing custom pack patterns. |
| **Recipe kind & station** | `kind: string`, `station: string` in `Recipe` (`src/state/recipes.ts`) | `RecipeKind` union (`'shaped' \| 'shapeless' \| 'multi' \| 'shulker_box' \| 'smithing_transform' \| 'smithing_trim' \| ...`) and `CraftingStation` (`'crafting_table' \| 'stonecutter' \| 'smithing_table' \| 'cartography_table' \| ... \| (string & {})`) | Compile-time safety for recipe queries. |
| **Container/Window IDs** | Numeric literals `0, 119, 120, 124` in `src/state/handlers/areas.ts`, `255` in `window-type.ts`, `-1` (`NO_CAUSE`) in `requests.ts` | Named `const` objects (`WindowIdNumber`, `FilterCause`) | Self-documenting, single source of truth. |
| **Branded IDs (optional)** | `entityId: bigint`, `uniqueId: bigint`, `runtimeId: number`, `requestId: number` | Consider lightweight branded types (`EntityRuntimeId`, `EntityUniqueId`, `BlockRuntimeId`, `StackRequestId`) internally | Prevents accidentally passing `uniqueId` where `runtimeId` is expected (a very common Bedrock protocol bug!). |

---

## 6. File Granularity & Unit Testability

Overall file granularity is **already strong** (average file size in `src/` is ~40 lines, and 100% coverage is enforced). The few files that are starting to accumulate multiple responsibilities and should be split before adding more features:

| File | Lines | Current Responsibilities | Suggested Split |
| --- | --- | --- | --- |
| `src/protocol/items.ts` | 201 | Item types, Ingredient types, name normalization, `ItemCodec` registry wrapper, item read/write (3 wire formats), ingredient read/write (2 wire formats) | `items/types.ts`, `items/codec.ts` (read/write items), `items/ingredients.ts` (read/write ingredients), `items/registry.ts` (item lookup & stack/durability metadata) |
| `src/client/client.ts` | 180 | Connection lifecycle, packet queue, tick loop, system runner, promise waiter (`until`/`wait`), screen shortcut methods | Extract `src/client/waiter.ts` (generic tick-based `WaitQueue` for `until`/`wait`/cancellation) and `src/client/loop.ts` (tick/frame scheduler & packet drain) so `Client` stays a thin ~90-line orchestrator |
| `src/state/draft.ts` | 157 | Slot delta tracking, action builders (`move`/`swap`/`drop`/`destroy`/`consume`/`craft`), output slot allocation & stack splitting, `accept()` | Extract `src/state/draft-output.ts` (output allocation & `roomFor` / `putBack`) from `Draft` core |
| `src/protocol/requests.ts` | 154 | Types (`SlotRef`, `Action`, `Request`, `Response`), `writeRequests`, `readRequests`, `readResponses`, container slot encoding | Split into `requests/types.ts`, `requests/write.ts`, `requests/read.ts` |
| `src/state/recipes.ts` | 101 | `crafting_data` parsing, recipe lookup, ingredient matching, hardcoded item tag regex table | Extract `src/state/item-tags.ts` (combining `item_component` tags + vanilla fallback tags) |

**Testability improvements:**
- Break the `protocol/codecs -> state` import cycle so every codec is testable with minimal plain-object fixtures instead of constructing a full `ClientState` + `prismarine-registry` (`stateOf()`).
- Make `test/e2e/inventory.test.ts` (376 lines) and `test/support/server.ts` reuse shared arena/command helpers once `commands` and isolated server instances are added.

---

## 7. Packet Queue, Tick Loop, Frame Tick, Input & Physics Flow

Your target flow matches the real Bedrock client architecture closely:

```
Network (async) ──▶ [ Inbound Packet Queue ]
                           │
        ┌──────────────────▼──────────────────┐
        │   50 ms Simulation Tick (20 Hz)     │
        │  1. Drain inbound packet queue      │  (handlers mutate state in FIFO order)
        │  2. Sample / latch hardware input   │  (keys, edges, camera orientation/delta)
        │  3. Physics simulation              │  (prismarine-physics BedrockSession)
        │  4. Outbound systems                │  (player_auth_input, digging, chunks, actions)
        │  5. Flush problems & wake waiters   │  (until / events)
        └─────────────────────────────────────┘
                           ▲
        ┌──────────────────┴──────────────────┐
        │  Optional Frame Tick (between ticks)│  (mouse delta / camera look / key edge sampling)
        └─────────────────────────────────────┘
```

### Does a Frame Tick make sense here?
**Yes — as an explicit, opt-in sub-tick input phase, NOT as a mandatory wall-clock render loop:**
- **Why it helps:**
  1. **Fixes `lookAt()` cleanly:** Updating camera orientation / mouse delta happens in the input layer (either via a frame tick or directly before the next tick) without firing an illegal mid-tick `player_auth_input` or bumping `player.tick`.
  2. **Models real Bedrock client differences accurately:** In real Bedrock recordings (`bedrock-data-tests`), `camera_orientation` / `interact_rotation` can diverge from body `yaw`/`pitch` between ticks, and button edge flags (`jump_down`, `sneak_down`, `sprint_down`) reflect hardware transitions that happened since the previous simulation tick.
  3. **Zero cost in fast headless tests:** With `ManualClock`, tests that only care about ticks call `clock.tick()` (which latches current input state directly). Tests specifically verifying mid-tick mouse movement, camera inertia, or key-tap edge detection call `clock.frame(dtMs)` between ticks (or `RealClock` optionally runs frames when a camera/input driver registers one).
- Full design, interfaces, and migration plan are detailed in [docs/plan/tick-and-input-architecture.md](docs/plan/tick-and-input-architecture.md).

---

## 8. `minecraft-data` Testing Gaps & How to Strengthen Validation

### Current Coverage Snapshot (Bedrock `1.26.70`)
- **Packets in `minecraft-data`:** `259` total packets in `1.26.70`.
  - **Handled by `src/state/handlers/`:** `31` clientbound packets (~12%).
  - **Built by `src/protocol/codecs/`:** `11` serverbound packets.
  - **Documented/version-tracked in `docs/*/config.ts`:** `~47` packets across `inventory` + `world`.
- **Static `minecraft-data` tables tested:** `0` directly validated (`blocks`, `blockStates`, `blockCollisionShapes`, `items`, `entities`, `biomes`, `effects`, `enchantments`, `recipes`, `instruments`, `materials`, `windows`, `language`).

### Concrete Improvements for `minecraft-data` Validation
1. **Type-generation & typecheck gate inside `npm run validate`:**
   - Currently `scripts/validate.ts` only runs `test/versions/*.test.ts`. A `minecraft-data` PR that renames a field, breaks `types-minecraft-data` generation, or introduces an invalid protodef type might only fail when `npm run types && npm run typecheck` runs. Add an optional `--check-types` mode (or default check) in `validate.ts`.
2. **Fix the `MapInfo` workaround in `scripts/types.ts`:**
   - `scripts/types.ts:11-22` currently patches `MapInfo` → `restBuffer` in a temp copy for `1.16.201`/`1.16.210`. Document or upstream the fix in `minecraft-data` so generated types work without patching.
3. **Byte-level & schema-invariant tests for high-risk PR #1372-style bugs:**
   - Extend `*.bytes.test.ts` and add a `schema.invariants.test.ts` across all 54 versions checking:
     - No dangling type references or undefined switch targets in `protocol.json`.
     - Every mapper value used by `src/protocol/codecs/` exists in the version's mapper (prevents protodef's silent-coerce-to-0 bug!).
     - Round-trip tests for *all* `packet_*` enum/mapper fields and optional/presence flags across versions (`1.26.40+` presence-flag regressions).
4. **Static `minecraft-data` data-table validation against live BDS & recordings:**
   - Cross-check `items` / `blocks` / `blockStates` against `start_game` + `item_registry` + `item_component` (verify every vanilla item/block name, stack size, durability, and state hash matches BDS).
   - Cross-check `blockCollisionShapes` against `prismarine-physics` movement recordings (server move corrections = immediate collision-shape bug signal!).
   - Cross-check `recipes` against `crafting_data`, `biomes` against `biome_definition_list`, `entities` against `available_entity_identifiers`, `effects`/`enchantments` against live BDS commands & NBT.
5. **Expand protocol topic coverage** (in priority order for both `minecraft-data` and BP/RP testing):
   - **Topic 3: Player & Movement** (`player_auth_input`, `move_player`, `correct_player_move_prediction`, `set_entity_motion`, `update_attributes`, `mob_effect`, `movement_effect`, `respawn`, `play_status`, `set_movement_authority`, `client_movement_prediction_sync`, `animate`, `client_camera_aim_assist`).
   - **Topic 4: Login, Resource & Behavior Packs** (`resource_packs_info`, `resource_pack_stack`, `resource_pack_client_response`, `resource_pack_data_info`, `resource_pack_chunk_request`, `resource_pack_chunk_data`, `item_component`, `update_block_properties`, `biome_definition_list`, `available_entity_identifiers`).
   - **Topic 5: Commands, Chat, Forms & UI** (`command_request`, `command_output`, `available_commands`, `text`, `set_title`, `modal_form_request`, `modal_form_response`, `clientbound_close_form`, `npc_dialogue`, `npc_request`, `set_display_objective`, `set_score`, `remove_objective`, `script_message`).
   - **Topic 6: Entities, Combat & Audio/FX** (`add_player`, `add_item_entity`, `move_entity`, `move_entity_delta`, `set_entity_data`, `entity_event`, `animate_entity`, `sync_entity_property`, `take_item_entity`, `play_sound`, `level_sound_event`, `spawn_particle_effect`, `camera_instruction`, `set_hud`, `update_client_input_locks`).

---

## 9. Tooling Optimization

### Current Setup
- `devDependencies`: only `@types/node` and `typescript@^5.9.0`.
- **No linter**, **no type-aware lint rules**, **no formatter**, **no unified `npm run check`**.
- `tsc` (JS-based TS 5.9) has to parse & check the 595 KB `src/protocol/generated/Bedrock.d.ts` union monolith on every run.

### Recommended Modern Toolchain (matching `bedrock-data-generator/node_modules/.bin`)

| Role | Tool | Why |
| --- | --- | --- |
| **Typechecker** | **TypeScript 7.x (`tsc`, native Go compiler — 7.0/7.1)** | 8–12× faster full typechecks, especially noticeable on the 595 KB merged `Bedrock.d.ts`. Drop-in replacement for `typescript@5.9` while keeping 100% official TS semantics. *(Monitor Oxc's **`tsrs`** — the experimental Rust TypeScript checker — as a future fast backend/alternative once stable.)* |
| **Linter + Type-Aware Linting** | **`oxlint` + `oxlint-tsgolint`** (`oxlint --type-aware`) | Near-instant Rust syntax/correctness rules + Go-backed type-aware rules (matching `bedrock-data-generator`). Critically catches async/promise bugs that `tsc` misses (`no-floating-promises`, `no-misused-promises`, `require-await`, `await-thenable`, `no-unnecessary-condition`, `switch-exhaustiveness-check`, `no-unsafe-type-assertion`, `consistent-type-imports`) and enforces public/internal module import boundaries (`no-restricted-imports`). Note: `oxlint --type-aware --type-check` can even report TS diagnostics in the same pass! |
| **Formatter** | **`oxfmt`** (or **`prettier`**, already used in `bedrock-data-generator`) | Eliminates style drift across contributors and AI-assisted edits with zero config friction. |
| **Test Runner & Coverage** | Keep native **`node --test`** (Node 24+/26+) | Zero dependency overhead, built-in V8 coverage (`scripts/coverage.ts` enforces 100%), supports native TS directly. |
| **Unified CI Script** | Add `"lint"`, `"format:check"`, `"check"` to `package.json` | Single command `npm run check` running `oxlint --type-aware`, `tsc`, `docs --check`, and `coverage`. |

**High-value `oxlint` rules specifically for this codebase:**
- `typescript/no-floating-promises` & `typescript/no-misused-promises` — prevents dropped `client.until(...)` / `screen.close()` / `client.wait(...)` calls.
- `typescript/switch-exhaustiveness-check` — guarantees every new enum/union member (e.g., new `BlockFace`, `Action['type']`, `ScreenKind`, `Digging['stage']`) causes a compile/lint error everywhere it's switched on.
- `typescript/no-unnecessary-condition` — catches dead null/bounds checks once magic numbers become narrow unions (e.g., `FACES[face]`).
- `import/no-cycle` — catches and prevents the `protocol/codecs <-> state` circular dependency.
- `no-restricted-imports` — enforces layered architecture (`state` cannot import `client`/`screens`, `protocol` cannot import `state`/`client`/`screens`).

---

## 10. Documentation Drift (Updated for `610ec67`)

The previous `review.md` targeted `ef48758` (before the monorepo-to-single-client consolidation in `a6baf69` and digging/placing in `610ec67`). Those old findings are resolved; remaining minor doc drift at `610ec67`:

1. **`docs/inventory/config.ts:78` → `docs/inventory/examples.md`:** Generated example snippets still say `` `client.act('${step.action}', ...)` ``, whereas `a6baf69` moved `act()` onto `client.stacks.act(...)` (and `screen.act(...)`).
2. **`README.md`:** Does not mention `review.md` / `docs/plan/` roadmap, `BlockFace` / `BlockLayer` conventions, or `npm run check` once linting is added.
3. **`docs/world/how-it-works.md`:** Accurate for `610ec67`; once `start_item_use_on` / `stop_item_use_on` / `animate` are added to `clickBlock`, the `Placing` section should be updated to reflect the full vanilla sequence.
4. **`docs/add-a-packet.md`:** Should add the layering rule (`protocol` does not import `state`), the `as const` enum convention for finite parameters, and the public vs. internal export boundary rule.
