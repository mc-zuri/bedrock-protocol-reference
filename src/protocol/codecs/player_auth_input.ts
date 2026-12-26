import type { Context } from '../items.ts'
import type { PacketsOut, Vec3 } from '../packets.ts'
import type { PlayerState } from '../../state/player.ts'

const NONE = { x: 0, z: 0 }

/** What the player does in a tick: it stands still and looks. */
export function playerAuthInput ({ position, rotation: { pitch, yaw }, tick, teleported }: PlayerState, { version }: Pick<Context, 'version'>): PacketsOut['player_auth_input'] {
  return {
    pitch,
    yaw,
    head_yaw: yaw,
    position,
    move_vector: NONE,
    input_data: version.inputForm === 'list'
      ? ['block_breaking_delay_enabled', 'vertical_collision', ...(teleported ? ['handled_teleport'] as const : [])]
      : { ...RELEASED, _value: version.smallIds ? 0 : 0n, block_breaking_delay_enabled: true, vertical_collision: true, handled_teleport: teleported },
    input_mode: 'mouse',
    play_mode: 'screen',
    interaction_model: 'crosshair',
    interact_rotation: { x: pitch, z: yaw },
    tick,
    delta: { x: 0, y: 0, z: 0 },
    // 1.26.40 and 1.26.45: the server disconnects a client that says false
    transaction_presence: true,
    item_stack_request_presence: true,
    block_action_presence: true,
    vehicle_rotation_presence: true,
    predicted_vehicle_presence: true,
    analogue_move_vector: NONE,
    raw_move_vector: NONE,
    camera_orientation: facing(pitch, yaw)
  }
}

const RELEASED = {
  ascend: false, descend: false, north_jump: false, jump_down: false, sprint_down: false, change_height: false, jumping: false,
  auto_jumping_in_water: false, sneaking: false, sneak_down: false, up: false, down: false, left: false, right: false, up_left: false, up_right: false,
  want_up: false, want_down: false, want_down_slow: false, want_up_slow: false, sprinting: false, sneak_toggle_down: false, persist_sneak: false,
  item_interact: false, item_stack_request: false, block_action: false, client_predicted_vehicle: false
}

function facing (pitch: number, yaw: number): Vec3 {
  const [p, y] = [pitch * Math.PI / 180, yaw * Math.PI / 180]
  return { x: -Math.sin(y) * Math.cos(p), y: -Math.sin(p), z: Math.cos(y) * Math.cos(p) }
}
