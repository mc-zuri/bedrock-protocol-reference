import { blockActions, breaksNow, type Digging } from './digging.ts'
import { breakBlock, type HeldContext } from './inventory_transaction.ts'
import type { PacketsOut, Vec3 } from '../packets.ts'

export interface AuthInputContext extends HeldContext {
  readonly player: HeldContext['player'] & {
    readonly entityId: bigint
    readonly rotation: { readonly pitch: number, readonly yaw: number }
    readonly tick: bigint
    readonly teleported: boolean
    readonly digging?: Digging | undefined
  }
  readonly globals: HeldContext['globals'] & { readonly serverBreaks: boolean }
}

type Out = PacketsOut['player_auth_input']
const NONE = { x: 0, z: 0 }

/** What the player does in a tick: it stands still, looks, and digs. */
export function playerAuthInput (state: AuthInputContext): Out {
  const { player: { position, rotation: { pitch, yaw }, tick, teleported, digging }, globals: { version } } = state
  const actions = version.digsInInput ? blockActions(state) : []
  const broken = version.digsInInput && digging && breaksNow(state) ? breakBlock(state, digging).transaction : undefined
  return {
    pitch,
    yaw,
    head_yaw: yaw,
    position,
    move_vector: NONE,
    input_data: version.inputForm === 'list'
      ? ['block_breaking_delay_enabled', 'vertical_collision', ...(teleported ? ['handled_teleport'] as const : []),
          ...(actions.length ? ['block_action'] as const : []), ...(broken ? ['item_interact'] as const : [])]
      : { ...RELEASED, _value: version.smallIds ? 0 : 0n, block_breaking_delay_enabled: true, vertical_collision: true, handled_teleport: teleported, block_action: actions.length > 0, item_interact: broken !== undefined },
    input_mode: 'mouse',
    play_mode: 'screen',
    interaction_model: 'crosshair',
    interact_rotation: { x: pitch, z: yaw },
    tick,
    ...(actions.length && { block_action: actions }),
    ...(broken && { transaction: { legacy: broken.legacy, actions: broken.actions, data: broken.transaction_data } as Out['transaction'] }),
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
