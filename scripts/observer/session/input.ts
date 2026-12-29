// What the user did in a tick, as the vanilla client says in its player_auth_input: the keys and the look, never where that took the player.
import type { Client } from '../../../src/client/client.ts'
import type { Vec3 } from '../../../src/protocol/packets.ts'
import { setKey, setLook, type ControlKey } from '../../../src/state/input.ts'
import { flagsOf } from './compare.ts'

const KEYS: Readonly<Record<ControlKey, string>> = { forward: 'up', back: 'down', left: 'left', right: 'right', jump: 'jump_down', sneak: 'sneak_down', sprint: 'sprint_down' }
const RAW = [
  'ascend', 'descend', 'change_height', 'want_up_slow', 'want_down_slow', 'sneak_toggle_down', 'up_left', 'up_right', 'down_left', 'down_right'
].map(flag => [flag, flag.replace(/_(.)/g, (_all, letter: string) => letter.toUpperCase())] as const)

interface Look { pitch: number, yaw: number, head_yaw: number, interact_rotation?: { x: number, z: number }, camera_orientation?: Vec3 }

export function press (client: Client, params: Readonly<Record<string, unknown>>): void {
  const { input } = client.state, flags = flagsOf(params['input_data'])
  for (const [key, flag] of Object.entries(KEYS)) setKey(input, key as ControlKey, flags.has(flag) || (key === 'sneak' && flags.has('sneak_current_raw')))
  // hit and let go since the last input
  if (flags.has('jump_pressed_raw') && flags.has('jump_released_raw') && !input.held.jump) for (const down of [true, false]) setKey(input, 'jump', down)
  input.raw = Object.fromEntries(RAW.map(([flag, name]) => [name, flags.has(flag)]))
  // only a screen leaves the player sneaking without a key for it
  input.screen = flags.has('sneaking') && !flags.has('sneak_down') && !flags.has('descend')
  look(client, params)
}

/** After the packets of the tick once more: one of them may turn the player, and the recording has what came of it. */
export function look ({ state: { input } }: Client, params: Readonly<Record<string, unknown>>): void {
  const look = params as unknown as Look
  // 1.20.60 has the turn of the vehicle there
  setLook(input, params['predicted_vehicle'] !== undefined && params['vehicle_rotation'] === undefined ? { pitch: input.camera.pitch, yaw: look.head_yaw } : look)
  // the camera is where the last frame had it, and nothing in a recording says when the frames were
  Object.assign(input.camera, { headYaw: look.head_yaw, interactRotation: look.interact_rotation, orientation: look.camera_orientation })
}
