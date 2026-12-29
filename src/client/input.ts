// Hardware input facade: updates keys and camera orientation/deltas without sending out-of-band packets.
import type { Client } from './client.ts'
import { eyesOf } from './crosshair.ts'
import { rotationTo } from './look.ts'
import type { Vec3 } from '../protocol/packets.ts'
import { clearKeys, setKey, setLook, turnBy, type ControlKey } from '../state/input.ts'

export class Input {
  private readonly client: Client
  private readonly tickHooks = new Set<() => void>()
  private readonly frameHooks = new Set<(dtMs: number) => void>()
  private stopFrames: (() => void) | undefined

  constructor (client: Client) {
    this.client = client
    client.internals.input = { runTickHooks: () => { this.runTickHooks() }, dispose: () => { this.dispose() } }
  }

  /** Holds or releases a movement key (takes effect on the next simulation tick). */
  setKey (key: ControlKey, pressed: boolean): void { setKey(this.client.state.input, key, pressed) }

  /** Holds or releases the attack key: it breaks the blocks that the player looks at. */
  attack (pressed: boolean): void {
    const { input } = this.client.state
    if (pressed) input.attackPressed = true
    input.attack = pressed
  }

  /** Releases all held movement keys. */
  clearKeys (): void { clearKeys(this.client.state.input) }

  /** Sets camera pitch and yaw directly (degrees). */
  look (pitch: number, yaw: number): void {
    const { state } = this.client
    setLook(state.input, { pitch, yaw })
    state.player.rotation = { pitch: state.input.camera.pitch, yaw: state.input.camera.yaw }
  }

  /** Aims the camera at a world point without sending an extra mid-tick packet. */
  lookAt (point: Vec3): void {
    const { pitch, yaw } = rotationTo(eyesOf(this.client.state), point)
    this.look(pitch, yaw)
  }

  /** Applies an incremental camera delta (e.g., during a frame tick). */
  turnBy (deltaYaw: number, deltaPitch: number): void {
    const { state } = this.client
    turnBy(state.input, deltaYaw, deltaPitch)
    state.player.rotation = { pitch: state.input.camera.pitch, yaw: state.input.camera.yaw }
  }

  /** Registers a pre-physics steering hook that runs each simulation tick after inbound packets are applied. */
  onTick (listener: () => void): () => void {
    this.tickHooks.add(listener)
    return () => { this.tickHooks.delete(listener) }
  }

  /** Registers a sub-tick frame hook for hardware input / smooth camera updates (lazily attaches to clock.onFrame). */
  onFrame (listener: (dtMs: number) => void): () => void {
    this.frameHooks.add(listener)
    this.stopFrames ??= this.client.clock.onFrame?.(dtMs => {
      for (const hook of [...this.frameHooks]) hook(dtMs)
    })
    return () => {
      this.frameHooks.delete(listener)
      if (!this.frameHooks.size) this.dispose()
    }
  }

  /** Runs pre-physics tick hooks. */
  private runTickHooks (): void {
    for (const hook of [...this.tickHooks]) hook()
  }

  /** Detaches any active frame subscription on disconnect. */
  private dispose (): void {
    this.stopFrames?.()
    this.stopFrames = undefined
  }
}
