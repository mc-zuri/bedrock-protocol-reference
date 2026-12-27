# Architecture Design: Headless Behavior Pack & Resource Pack E2E Testing Framework

This document defines how `bedrock-protocol-reference` can evolve from a protocol reference & `minecraft-data` validator into a **fast, headless E2E automation framework** for testing Minecraft Bedrock Behavior Packs (BP) and Resource Packs (RP).

---

## 1. Why a Headless Protocol Client Beats GUI / GameTest Alone

| Approach | Speed | Tests Client–Server Wire & Pack Sync? | Tests `@minecraft/server-ui` Forms, Inventory, Input, Camera, Audio/FX? | CI-Friendly (Linux/Windows headless)? |
| --- | --- | --- | --- | --- |
| Real Minecraft Client UI automation | Very slow (GPU, launch, OCR/clicks) | Yes | Yes | Very hard |
| BDS GameTest (`@minecraft/server-gametest`) | Fast (server-only) | **No** (simulated fake players bypass network, packs, UI forms, client prediction) | **No** (cannot test forms, resource pack downloads, client inputs, block-breaking feel, HUD, camera) | Yes |
| **`bedrock-protocol-reference` Headless E2E** | **Fast** (real BDS + lightweight Node bots, parallel lanes) | **Yes** (real RakNet/NetherNet packets, real pack handshake & custom components) | **Yes** (modal/action/message forms, real inputs/physics, inventory, sounds, particles, HUD, titles, scoreboards) | **Yes** (no GPU, zero GUI) |

---

## 2. Target Developer Experience

```ts
import assert from 'node:assert/strict'
import { suite, test } from 'node:test'
import { BlockFace, HotbarSlot } from 'bedrock-protocol-reference'
import { startServer, createArena } from 'bedrock-protocol-reference/testing'

suite('My Add-On E2E', () => {
  test('custom block opens modal form and grants custom item', async () => {
    await using server = await startServer({
      version: '1.26.70',
      behaviorPacks: ['./packs/my-bp'],
      resourcePacks: ['./packs/my-rp'],
      experiments: ['beta_apis'],
      failOnContentErrors: true,
    })

    await using client = await server.connect({ username: 'Tester' })
    const arena = await createArena(client, { lane: 0 })

    // 1. Verify packs negotiated cleanly
    assert.ok(client.packs.hasBehaviorPack('my-bp-uuid'))
    assert.ok(client.packs.hasResourcePack('my-rp-uuid'))

    // 2. Place custom block & interact
    await arena.placeBlock(arena.station, 'mypack:pedestal')
    const formPromise = client.forms.nextActionForm()
    await client.interaction.clickBlock(arena.station, BlockFace.Up)

    // 3. Respond to @minecraft/server-ui ActionFormData
    const form = await formPromise
    assert.equal(form.title, 'Choose Reward')
    await form.select(0)

    // 4. Assert custom item, chat/title feedback, and zero BDS script/pack errors
    await client.until(() => client.inventory.count('mypack:laser_sword') === 1, 'reward item')
    assert.equal(server.contentErrors.length, 0)
  })
})
```

---

## 3. Core Subsystems Required

### 3.1 Isolated BDS Runner with Pack Mounting (`src/testing/server/`)

Adapt the battle-tested server runner from `bedrock-data-tests/src/server/` (`install.ts`, `instance.ts`, `ports.ts`, `lock.ts`, `process.ts`, `properties.ts`) and add pack orchestration:

1. **Pack Discovery & Auto-Activation:**
   - Accept paths to Behavior Packs and Resource Packs.
   - Read each pack's `manifest.json` (`header.uuid`, `header.version`, `modules`, `dependencies`) and validate schema basics before launching BDS.
   - Copy or junction/symlink packs into the isolated instance's `worlds/<level>/behavior_packs/` and `worlds/<level>/resource_packs/`.
   - Auto-generate `world_behavior_packs.json` and `world_resource_packs.json` with exact `{ pack_id, version }` entries.
   - Support optional `texturepack-required=true` in `server.properties` to test forced RP downloads.
2. **Experiments & Script API Support:**
   - Support enabling experiments (`beta_apis`, `data_driven_biomes`, `upcoming_creator_features`, etc.) via a pre-seeded `level.dat` template or NBT patcher so Script API packs run out of the box.
   - Configure `server.properties` with:
     - `content-log-file-enabled=true`
     - `content-log-console-output-enabled=true`
     - `content-log-level=warning` (configurable)
3. **Structured Content-Log Assertion Engine:**
   - Parse BDS stdout + `ContentLog__*.txt` into structured entries: `{ level: 'error' | 'warning' | 'info', area: 'Scripting' | 'Blocks' | 'Items' | 'Molang' | 'Json' | string, message: string }`.
   - Expose `server.contentErrors` and `server.contentWarnings`, plus `failOnContentErrors: true` option that fails teardown automatically if any pack JSON, Molang, or Script API runtime exception occurred during the test!
4. **Fast Parallel Execution:**
   - Share one booted BDS instance across a suite using spatial **Lanes / Arenas** (from `bedrock-data-tests/src/harness/arena.ts`): each test gets a clean platform (`enterLane`), independent bot or reset player state, and optional multi-bot support (`server.connect({ username: 'P1' })`, `server.connect({ username: 'P2' })`).

### 3.2 Pack Handshake & Custom Definitions (`src/state/packs.ts`, `src/client/packs.ts`)

| Packet | Purpose for BP/RP Testing |
| --- | --- |
| `resource_packs_info` | Lists required/available Resource Packs (`uuid`, `version`, `size`, `content_key`, CDN URLs). |
| `resource_pack_stack` | Lists active Behavior Pack stack, Resource Pack stack, and active `experiments`. |
| `resource_pack_client_response` | Client replies `have_all_packs` / `send_packs` / `completed` — allows testing actual RP chunk downloads (`resource_pack_data_info`, `resource_pack_chunk_request`, `resource_pack_chunk_data`) as well as fast-skip mode. |
| `item_registry` + `item_component` | Registers custom Behavior Pack items, components (durability, stack size, food, cooldowns, wearables, custom tags). Must feed `ItemCodec` and `item-tags.ts` so `client.inventory` & recipes recognize custom items natively. |
| `start_game` (`block_properties`) + `update_block_properties` | Registers custom Behavior Pack block definitions, permutations, and states into `prismarine-registry` so `world.blockAt()` returns `"mypack:pedestal[lit=true]"` instead of throwing on unknown runtime IDs. |
| `available_entity_identifiers` | Registers custom Behavior Pack entity types (`mypack:boss_golem`). |
| `biome_definition_list` / `compressed_biome_definitions` | Verifies custom biome registration. |

### 3.3 Script API & UI Form Automation (`src/client/forms.ts`, `src/state/forms.ts`)

A huge portion of modern Bedrock Behavior Packs use `@minecraft/server-ui` (`ActionFormData`, `MessageFormData`, `ModalFormData`) and `script_message` / NPC dialogue:

- **Packets:** `modal_form_request`, `modal_form_response`, `clientbound_close_form`, `npc_dialogue`, `npc_request`, `script_message`.
- **Typed Public API:**
  - Parse `modal_form_request`'s JSON payload into a discriminated union:
    - `ActionForm`: `{ kind: 'form', id, title, content, buttons: { text, image? }[], select(index): Promise<void>, cancel(): Promise<void> }`
    - `MessageForm`: `{ kind: 'modal', id, title, content, button1, button2, choose(button: 1 | 2): Promise<void>, cancel(): Promise<void> }`
    - `ModalForm`: `{ kind: 'custom_form', id, title, fields: ModalField[], submit(values): Promise<void>, cancel(): Promise<void> }`
  - `client.forms.nextForm(ticks?)`, `client.forms.nextActionForm(ticks?)`, `client.forms.nextModalForm(ticks?)`.
  - Track `clientbound_close_form` (`form.closed` state) so tests can verify server-forced form closure.

### 3.4 Observability Facades for Pack Assertions

Behavior Packs communicate outcomes to players via many channels beyond blocks and inventories. Each needs a small, pure state store + handler + clean client facade:

| Facade | Packets | Key Assertions Enabled |
| --- | --- | --- |
| `client.commands` | `command_request`, `command_output`, `available_commands` | Execute `/scriptevent`, `/function`, `/give`, `/summon`, `/setblock`, custom slash commands; assert `CommandResult` & tab-completion metadata. |
| `client.chat` | `text`, `set_title`, `toast_request` | Assert chat broadcasts, whisper messages, title/subtitle/actionbar text, translation keys & parameters (`rawtext`), toast notifications. |
| `client.scoreboards` | `set_display_objective`, `set_score`, `remove_objective`, `set_scoreboard_identity` | Assert sidebar/list/belowname objectives and player/fake-player scores. |
| `client.entities` | `add_entity`, `add_player`, `add_item_entity`, `remove_entity`, `move_entity`, `move_entity_delta`, `set_entity_data`, `set_entity_motion`, `update_attributes`, `mob_effect`, `animate_entity`, `entity_event`, `sync_entity_property` | Assert custom entity spawns, health/attributes, potion effects, dynamic entity properties (`sync_entity_property`), animations, and entity interactions/attacks. |
| `client.feedback` (Audio / FX / Camera / HUD) | `play_sound`, `level_sound_event`, `stop_sound`, `spawn_particle_effect`, `camera_instruction`, `camera_presets`, `camera_shake`, `set_hud`, `update_client_input_locks` | Assert custom RP sounds played, particles spawned at coordinates, camera fades/presets, HUD elements hidden/shown, and input locks applied by scripts. |

### 3.5 Packet Ring-Buffer & Failure Replay

When a headless E2E test fails in CI:
- Keep an optional in-memory ring buffer of the last `N` inbound/outbound packets (with tick timestamps and raw hex buffers).
- On test failure, write a compact diagnostic bundle to `out/failures/<test-name>/`:
  - `packets.json` (last N ticks of packets — replayable offline with `ManualClock`!)
  - `content-log.txt` (BDS pack/script errors & warnings)
  - `state-snapshot.json` (player position, inventory, open screen, nearby entities, active forms)
- This bridges both goals: any failure found during pack testing can immediately become an offline deterministic unit/regression test!

---

## 4. Suggested Incremental Delivery Order

1. **First (low effort, immediate value):** `commands` + `chat`/`text`/`set_title` + `item_component` + isolated BDS server runner with `content-log` parsing & BP/RP mounting.
2. **Second (unlocks `@minecraft/server-ui` & custom blocks/entities):** `forms` (`modal_form_request`/`response`) + `start_game.block_properties` + `entities` (`move_entity`, `set_entity_data`, `update_attributes`, `mob_effect`, `sync_entity_property`).
3. **Third (full client realism & RP verification):** `packs` (RP download/verification) + `scoreboards` + `feedback` (sounds, particles, camera, HUD, input locks) + failure ring-buffer recorder.
