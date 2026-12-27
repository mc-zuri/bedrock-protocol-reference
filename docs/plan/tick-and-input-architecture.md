# Architecture Design: Packet Queue, Tick Loop, Frame Input & Physics

This document specifies the client simulation loop for `bedrock-protocol-reference`, aligning it with how the real Minecraft Bedrock client processes network packets, hardware input, physics simulation, and serverbound traffic—while remaining 100% deterministic and instant under `ManualClock`.

---

## 1. Problems with the Current Loop

Today (`src/client/client.ts`), the tick loop already has the right basic shape (queue packets → drain on tick → run systems → wake waiters), but has three structural limitations:

1. **Out-of-band `sendInput()` in `Interaction.lookAt()` (`src/client/interaction.ts:17-21`):**
   Calling `lookAt()` calls `sendInput(this.client)` immediately, outside `step()`. This sends a duplicate `player_auth_input` mid-tick, increments `player.tick++` early, clears `player.teleported`, and advances `player.digging` prematurely if the player is digging.
2. **No hardware input layer or frame/tick separation:**
   There is no representation of held keys (`forward`, `back`, `left`, `right`, `jump`, `sneak`, `sprint`), edge triggers (`jump_down`, `sneak_down`), or sub-tick camera orientation/delta (`camera_orientation`, `interact_rotation`).
3. **No physics simulation stage:**
   `playerAuthInput()` always emits `move_vector: { x: 0, z: 0 }` and `delta: { x: 0, y: 0, z: 0 }`, and server movement packets (`set_entity_motion`, `update_attributes`, `mob_effect`, `movement_effect`) are not handled.

---

## 2. How the Real Bedrock Client Works vs. Our Headless Model

In the real Bedrock client:
- **Network thread** receives RakNet/NetherNet packets asynchronously and pushes decoded packets into an inbound queue.
- **Render / Frame loop** runs at variable FPS (e.g., 60–144 Hz). At the start of each frame, it polls hardware input:
  - Applies mouse/stick movement deltas to camera pitch/yaw and `camera_orientation`.
  - Updates pressed key states and records edge transitions (pressed/released since last simulation tick).
- **Simulation Tick** runs at a fixed **20 Hz (every 50 ms)**:
  1. Drains inbound server packets in arrival order and applies them to game/world/player state (including teleports, knockback, move corrections, block updates, inventory updates).
  2. Samples/latches hardware input changes (pressed keys, edge triggers accumulated since the previous tick, camera direction & movement delta).
  3. Runs client-side physics simulation against the updated world state (computing new position, velocity, collisions, and prediction history for rewind).
  4. Sends `player_auth_input` (with movement, camera, digging `block_action`, and item transactions) or legacy `move_player` (client authority), plus queued interactions and chunk/subchunk requests.

### How to Model Frame Ticks Cleanly in a Headless Library

Running a constant 60 Hz wall-clock timer in a headless Node library would waste CPU and introduce non-determinism in tests. Instead, model **Frame Ticks as an optional, explicit phase** on the `Clock` and `InputState`:

```mermaid
flowchart TD
    Net["Server Packets (async)"] --> Q["Inbound Packet Queue (FIFO)"]
    HW["API / Script / Pathfinder Input Changes"] --> InBuf["InputState (keys, edges, camera delta)"]
    Frame["Optional Frame Tick (clock.frame(dtMs))"] -->|"updates camera delta & key edges"| InBuf

    Q --> P1
    subgraph Tick ["50 ms Simulation Tick (Client.step)"]
        P1["1. Drain Packet Queue → applyPacket(state, pkt)"]
        P2["2. Pre-Physics Hooks & Latch Input Snapshot"]
        P3["3. Physics Simulation (prismarine-physics session)"]
        P4["4. Outbound Systems (auth_input / move_player, digging, actions, chunks)"]
        P5["5. Flush Problems & Wake Waiters (until / events)"]
        P1 --> P2 --> P3 --> P4 --> P5
    end
    InBuf --> P2
```

**Why this works for both real-time E2E and deterministic offline tests:**
- **Fast headless tests (`ManualClock`):** Calling `await clock.tick()` runs all 5 phases immediately. Input changes set via `client.input` (`setKey`, `lookAt`, `turnBy`) are automatically latched in Phase 2—no frame ticks needed unless a test specifically exercises sub-tick camera/key behavior.
- **Frame-accurate tests (`ManualClock.frame(dtMs)`):** A test can simulate sub-tick mouse turns or rapid key tap/release between ticks (`clock.frame(16)` → `input.turnBy(dx, dy)` → `clock.frame(16)` → `clock.tick()`), verifying that `interact_rotation` / `camera_orientation` and edge flags (`jump_down`, `sneak_down`) match vanilla client recordings bit-for-bit.
- **Live BDS (`RealClock`):** Fixed 50 ms simulation ticks (with `.unref()`). Optional frame callbacks only run if a caller registers a frame-rate input driver (e.g., smooth camera interpolation).

---

## 3. Concrete Module & Type Design

### 3.1 Erasable Input Types (`src/state/input.ts`)

```ts
import type { Vec3 } from '../protocol/packets.ts'

export const ControlKey = {
  Forward: 'forward',
  Back: 'back',
  Left: 'left',
  Right: 'right',
  Jump: 'jump',
  Sneak: 'sneak',
  Sprint: 'sprint',
} as const
export type ControlKey = (typeof ControlKey)[keyof typeof ControlKey]

export interface CameraState {
  pitch: number
  yaw: number
  headYaw?: number | undefined
  /** Accumulated mouse/camera delta since the previous simulation tick. */
  deltaPitch: number
  deltaYaw: number
  /** Optional decoupled camera rotation/orientation (for camera-relative / free-camera tests). */
  interactRotation?: { readonly x: number, readonly z: number } | undefined
  orientation?: Vec3 | undefined
}

export interface InputState {
  /** Currently held hardware keys. */
  held: Record<ControlKey, boolean>
  /** Keys that transitioned from up → down since the last tick (latched & cleared each tick). */
  pressedEdges: Partial<Record<ControlKey, boolean>>
  /** Keys that transitioned from down → up since the last tick (latched & cleared each tick). */
  releasedEdges: Partial<Record<ControlKey, boolean>>
  /** Extra version-specific raw input flags (e.g., ascend, descend, diagonals). */
  raw?: Readonly<Record<string, boolean>> | undefined
  camera: CameraState
}
```

### 3.2 Clock Extension (`src/client/clock.ts`)

```ts
export interface Clock {
  /** Simulation ticks elapsed. */
  readonly now: number
  /** Registers a fixed simulation tick listener (50 ms in RealClock). */
  onTick: (listener: () => void) => () => void
  /** Optional sub-tick frame listener (receives delta time in ms). */
  onFrame?: (listener: (dtMs: number) => void) => () => void
}
```

- `ManualClock` adds `async frame (dtMs = 16.6667): Promise<void>` alongside `async tick (count = 1): Promise<void>`.
- `RealClock` calls `this.timer.unref()` so idle timers never prevent clean Node process exit.

### 3.3 Fixing `Interaction.lookAt()` & Tick-Aligned Actions

**Before (buggy):**
```ts
lookAt (point: Vec3): void {
  const { player } = this.client.state
  player.rotation = rotationTo(player.position, point)
  sendInput(this.client) // BUG: sends player_auth_input mid-tick & increments player.tick!
}
```

**After (tick-aligned):**
1. **Immediate state update (non-sending):** `client.input.lookAt(point)` sets `camera.pitch`, `camera.yaw`, and records `deltaPitch`/`deltaYaw` without sending any packet.
2. **Tick-aligned look (`await client.interaction.lookAt(point)` or internal `aimAndClick`):**
   - Updates `client.input.lookAt(point)`.
   - Either waits 1 tick (`await client.tick()`) so the server receives the updated look in the normal `player_auth_input` tick before the interaction, **or** schedules the interaction packet into the **post-input action queue** of the current/next tick so `player_auth_input` (with the new rotation) and `inventory_transaction` go out together in the same tick batch—exactly as the vanilla client does!
   - Recommendation: use a **tick-aligned action queue** (Phase 4 runs `player_auth_input` first, then drains queued tick-aligned interaction packets like `start_item_use_on` + `swing_arm` + `click_block`). That way:
     - `clickBlock()` has zero extra tick latency when called before a tick fires.
     - `player.tick` increments strictly once per 50 ms tick.
     - Digging stages never advance prematurely.

### 3.4 Spawn Handshake Order

Match vanilla Bedrock & `bedrock-data-tests/src/client/BedrockClient.ts`:
1. Listen for `play_status` (`status === 'player_spawn'`) in `Client.receive()` (before `bedrock-protocol` emits `spawn` / sends `set_local_player_as_initialized`).
2. Drain all queued packets up to and including `play_status` so `start_game`, `item_registry`, `item_component`, and `crafting_data` are already in `state`.
3. Send handshake responses in vanilla order:
   - `serverbound_loading_screen` (`LoadingScreenType.Start`) if supported (`1.21.20+`).
   - `client_camera_aim_assist` (`clear`) if supported (`1.21.70+`).
   - `serverbound_loading_screen` (`LoadingScreenType.End`) if supported (`1.21.20+`).
   - `move_player` (initial position) if `< 1.20.50`.
4. Mark `spawned = true` once `spawn` completes.

### 3.5 Pluggable Physics Engine Interface (`src/physics/types.ts`)

Keep `src/state/` completely independent of `prismarine-physics` so unit tests stay tiny and fast:

```ts
export interface PhysicsTickInput {
  readonly tick: bigint
  readonly input: LatchedInput
  readonly world: WorldState
}

export interface PhysicsEngine {
  handlePacket (name: keyof PacketsIn, params: unknown): void
  step (player: PlayerState, input: PhysicsTickInput): AuthInputFields
  reset (player: PlayerState): void
}
```

- **Default in lightweight/protocol-only mode (optional):** `NoopPhysicsEngine` (standing still, zero extra dependency cost for pure inventory/world unit tests).
- **Default in full client / E2E mode:** `BedrockPhysicsEngine` wrapping `prismarine-physics` (`BedrockSession` + `WorldState` block adapter), matching `bedrock-data-tests/src/physics/engine.ts`.

---

## 4. Tick Phase Execution Order Summary

| Phase | Owner | Side Effects |
| --- | --- | --- |
| **0. Between ticks (optional)** | `Clock.onFrame` / `client.input.*` | Mutates `state.input` (`held`, `pressedEdges`, `releasedEdges`, `camera`). **Never sends packets.** |
| **1. Packet Drain** | `Client.takePackets()` | FIFO `applyPacket(state, packet)` for all queued packets. Feeds server movement packets (`start_game`, `move_player`, `correct_player_move_prediction`, `set_entity_motion`, `update_attributes`, `mob_effect`, `movement_effect`) into `physics.handlePacket()`. |
| **2. Input Sample & Steering** | Pre-physics hooks (e.g., `pathfinder`) + `latchInput(state.input)` | Steering updates `state.input`; `latchInput` captures snapshot of held keys, edges, and camera delta, then resets per-tick edge/delta accumulators. |
| **3. Physics Simulation** | `movement` system | If `spawned` and player's chunk column is loaded, steps `physics.step(player, latchedInput)` → updates `player.position` (feet/eyes), velocity, collision flags, and produces `AuthInputFields`. |
| **4. Outbound Systems** | `input` / `movement`, queued interactions, `chunks` | Sends `player_auth_input` (with version-gated flags, digging `block_action`, and `break_block` transaction) or legacy `move_player`; flushes queued tick-aligned interaction packets; sends `client_cache_blob_status` & `subchunk_request`; advances `player.tick++` and `digging.stage`. |
| **5. Diagnostics & Waiters** | `Client.step()` | Moves `state.problems` → `client.problems`, emits tick events, evaluates `waiting` predicates (`until` / `wait`). |
