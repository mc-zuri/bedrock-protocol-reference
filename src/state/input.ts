// Hardware input state: pressed keys, edge transitions, and camera look/delta sampled between and during ticks.
import type { Vec3 } from '../protocol/packets.ts'
import type { ClientState } from './state.ts'

export const ControlKey = {
  Forward: 'forward',
  Back: 'back',
  Left: 'left',
  Right: 'right',
  Jump: 'jump',
  Sneak: 'sneak',
  Sprint: 'sprint'
} as const
export type ControlKey = (typeof ControlKey)[keyof typeof ControlKey]

export type HeldKeys = Record<ControlKey, boolean>

export interface CameraState {
  pitch: number
  yaw: number
  headYaw?: number | undefined
  /** Accumulated camera delta since the previous simulation tick. */
  deltaPitch: number
  deltaYaw: number
  /** Optional decoupled camera rotation/orientation (when mouse moves apart from body). */
  interactRotation?: { readonly x: number, readonly z: number } | undefined
  orientation?: Vec3 | undefined
  /** Where the last frame had the eyes, for who draws: the crosshair of the keys looks from there in the next tick. Else from where the player is. */
  eyes?: Vec3 | undefined
}

export interface InputState {
  /** Currently held hardware keys. */
  held: HeldKeys
  /** Keys that transitioned up -> down since the previous simulation tick. */
  pressedEdges: Partial<Record<ControlKey, boolean>>
  /** Keys that transitioned down -> up since the previous simulation tick. */
  releasedEdges: Partial<Record<ControlKey, boolean>>
  /** Extra version-specific raw input flags (e.g., ascend, descend, diagonals). */
  raw?: Readonly<Record<string, boolean>> | undefined
  camera: CameraState
  /** The attack key is held, and it was pressed since the last tick. */
  attack?: boolean | undefined
  attackPressed?: boolean | undefined
  /** The player gets off what it rides: the button of a touch screen, as the sneak key does. */
  dismount?: boolean | undefined
  /** A screen has the keys. It fades in and out by the frames, so not just while the server has one open. */
  screen?: boolean | undefined
  /** How the player picks what to use. The client keeps it for as long as it runs. Before 1.19.50 it is one or the other, and no packet says which. */
  interactionModel?: 'touch' | 'crosshair' | 'classic' | undefined
  /** The client lets a server help the player to aim: a setting that it keeps for the whole session. */
  aimAssist?: boolean | undefined
}

/** Snapshot latched at the start of a simulation tick before physics runs. */
export interface LatchedInput {
  readonly held: Readonly<HeldKeys>
  readonly pressedEdges: Readonly<Partial<Record<ControlKey, boolean>>>
  readonly releasedEdges: Readonly<Partial<Record<ControlKey, boolean>>>
  readonly raw?: Readonly<Record<string, boolean>> | undefined
  readonly camera: Readonly<CameraState>
  readonly dismount?: boolean
  readonly screen?: boolean
  readonly interactionModel?: InputState['interactionModel']
}

const noKeys = (): HeldKeys => ({ forward: false, back: false, left: false, right: false, jump: false, sneak: false, sprint: false })

export const createInput = (): InputState => ({
  held: noKeys(),
  pressedEdges: {},
  releasedEdges: {},
  camera: { pitch: 0, yaw: 0, deltaPitch: 0, deltaYaw: 0 }
})

/** Updates a hardware key and records edge transitions since the previous tick. */
export function setKey (input: InputState, key: ControlKey, pressed: boolean): void {
  if (input.held[key] === pressed) return
  input.held[key] = pressed
  if (pressed) input.pressedEdges[key] = true
  else input.releasedEdges[key] = true
}

/** Releases all held keys, recording release edges for any keys that were down. */
export function clearKeys (input: InputState): void {
  for (const key of Object.values(ControlKey)) setKey(input, key, false)
}

/** Sets camera pitch/yaw directly, recording delta from the previous camera angles. */
export function setLook (input: InputState, { pitch, yaw }: { readonly pitch: number, readonly yaw: number }): void {
  input.camera.deltaPitch += pitch - input.camera.pitch
  input.camera.deltaYaw += yaw - input.camera.yaw
  input.camera.pitch = pitch
  input.camera.yaw = yaw
}

/** The server has turned the player: its next input looks there. */
export function face ({ player, input: { camera } }: ClientState, rotation: { pitch: number, yaw: number }): void {
  player.rotation = rotation
  Object.assign(camera, rotation)
}

/** Applies an incremental mouse/hardware look delta (clamping pitch to [-90, 90]). */
export function turnBy (input: InputState, deltaYaw: number, deltaPitch: number): void {
  const nextPitch = Math.max(-90, Math.min(90, input.camera.pitch + deltaPitch))
  input.camera.deltaPitch += nextPitch - input.camera.pitch
  input.camera.deltaYaw += deltaYaw
  input.camera.pitch = nextPitch
  input.camera.yaw += deltaYaw
}

/** Captures the current hardware input snapshot for a simulation tick and clears per-tick edges and deltas. */
export function latchInput (input: InputState): LatchedInput {
  const snapshot: LatchedInput = {
    held: { ...input.held },
    pressedEdges: { ...input.pressedEdges },
    releasedEdges: { ...input.releasedEdges },
    ...(input.dismount && { dismount: true }),
    ...(input.screen && { screen: true }),
    ...(input.interactionModel && { interactionModel: input.interactionModel }),
    ...(input.raw && { raw: { ...input.raw } }),
    camera: { ...input.camera }
  }
  input.pressedEdges = {}
  input.releasedEdges = {}
  input.dismount = false
  input.camera.deltaPitch = 0
  input.camera.deltaYaw = 0
  input.camera.eyes = undefined
  return snapshot
}
