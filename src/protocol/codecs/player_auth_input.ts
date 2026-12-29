import { blockActions, breaksNow, type Digging } from './digging.ts'
import { breakBlock, type HeldContext } from './inventory_transaction.ts'
import type { GameMode, PacketsOut, Vec3 } from '../packets.ts'

export interface InputSnapshot {
  readonly held: Readonly<{
    forward: boolean
    back: boolean
    left: boolean
    right: boolean
    jump: boolean
    sneak: boolean
    sprint: boolean
  }>
  readonly pressedEdges?: Readonly<Partial<Record<'jump' | 'sneak' | 'sprint', boolean>>>
  readonly raw?: Readonly<Record<string, boolean>> | undefined
  readonly interactionModel?: 'touch' | 'crosshair' | 'classic' | undefined
  readonly camera?: Readonly<{
    pitch: number
    yaw: number
    headYaw?: number | undefined
    interactRotation?: { readonly x: number, readonly z: number } | undefined
    orientation?: Vec3 | undefined
  }>
}

/** Physics-computed fields for a tick (compatible with prismarine-physics Bedrock engine). */
export interface AuthInputPhysics {
  readonly pitch: number
  readonly yaw: number
  readonly head_yaw: number
  readonly position: Vec3
  readonly delta: Vec3
  readonly move_vector: { readonly x: number, readonly z: number }
  readonly analogue_move_vector: { readonly x: number, readonly z: number }
  readonly raw_move_vector: { readonly x: number, readonly z: number }
  readonly camera_orientation: Vec3
  readonly interact_rotation: { readonly x: number, readonly z: number }
  readonly input_data: readonly string[]
  /** When the client moves the vehicle: the position and the delta are the vehicle's too. */
  readonly vehicle_rotation?: { readonly x: number, readonly z: number }
  readonly predicted_vehicle?: bigint
}

export interface AuthInputContext extends HeldContext {
  readonly player: HeldContext['player'] & {
    readonly entityId: bigint
    readonly gameMode: GameMode
    readonly rotation: { readonly pitch: number, readonly yaw: number }
    readonly tick: bigint
    readonly teleported: boolean
    readonly missed?: boolean
    readonly digging?: Digging | undefined
    readonly using?: { readonly since: bigint } | undefined
    readonly tapped?: { readonly since: bigint } | undefined
  }
  readonly globals: HeldContext['globals'] & { readonly serverBreaks: boolean }
}

type Out = PacketsOut['player_auth_input']
type InputFlagName = Extract<Out['input_data'], readonly unknown[]>[number]

/** What the player does in a tick: hardware input or physics-simulated movement, look, and digging. */
export function playerAuthInput (state: AuthInputContext, options: { input?: InputSnapshot, physics?: AuthInputPhysics, request?: NonNullable<Out['item_stack_request']> } = {}): Out {
  const { player: { position: playerPos, rotation, tick, teleported, digging, using, tapped, missed }, globals: { version } } = state
  const { input, physics, request } = options
  const pitch = physics?.pitch ?? input?.camera?.pitch ?? rotation.pitch
  const yaw = physics?.yaw ?? input?.camera?.yaw ?? rotation.yaw
  const headYaw = input?.camera?.headYaw ?? physics?.head_yaw ?? yaw
  const turned = version.looksAsVehicle ? physics?.vehicle_rotation : undefined
  const position = physics?.position ?? playerPos
  const delta = physics?.delta ?? { x: 0, y: 0, z: 0 }
  const move = physics?.move_vector ?? moveVectorOf(input?.held)
  const actions = version.digsInInput ? blockActions(state) : []
  const broken = version.digsInInput && digging && breaksNow(state) ? breakBlock(state, digging, digging.told).transaction : undefined

  const flags = collectFlags({ version, teleported, missed: missed === true, startsUse: (using ?? tapped)?.since === tick, hasBlockAction: actions.length > 0, hasItemInteract: broken !== undefined, hasRequest: request !== undefined, input, physics })
  const inputData: Out['input_data'] = version.inputForm === 'list'
    ? flags as InputFlagName[]
    : { ...RELEASED, _value: version.smallIds ? 0 : 0n, ...Object.fromEntries(flags.map(flag => [flag, true])) }

  return {
    pitch: turned?.x ?? pitch,
    yaw: turned?.z ?? yaw,
    head_yaw: headYaw,
    position,
    move_vector: move,
    input_data: inputData,
    input_mode: 'mouse',
    play_mode: 'screen',
    interaction_model: input?.interactionModel ?? (version.protocol < 560 ? 'crosshair' : 'touch'),
    interact_rotation: input?.camera?.interactRotation ?? physics?.interact_rotation ?? { x: pitch, z: yaw },
    tick,
    ...(actions.length && { block_action: actions }),
    ...(request && { item_stack_request: request }),
    ...(broken && { transaction: { legacy: broken.legacy, actions: broken.actions, data: broken.transaction_data } as Out['transaction'] }),
    ...(physics?.predicted_vehicle !== undefined && { vehicle_rotation: physics.vehicle_rotation, predicted_vehicle: physics.predicted_vehicle }),
    delta,
    // 1.26.40 and 1.26.45: the server disconnects a client that says false
    transaction_presence: true,
    item_stack_request_presence: true,
    block_action_presence: true,
    vehicle_rotation_presence: true,
    predicted_vehicle_presence: true,
    analogue_move_vector: physics?.analogue_move_vector ?? move,
    raw_move_vector: physics?.raw_move_vector ?? move,
    camera_orientation: input?.camera?.orientation ?? physics?.camera_orientation ?? facing(pitch, yaw)
  }
}

const FLAG_SINCE_PROTOCOL: Readonly<Record<string, number>> = {
  block_breaking_delay_enabled: 685, // 1.21.0
  vertical_collision: 729, // 1.21.30
  horizontal_collision: 729 // 1.21.30
}

function collectFlags ({ version, teleported, missed, startsUse, hasBlockAction, hasItemInteract, hasRequest, input, physics }: {
  version: AuthInputContext['globals']['version']
  teleported: boolean
  missed: boolean
  startsUse: boolean
  hasBlockAction: boolean
  hasItemInteract: boolean
  hasRequest: boolean
  input?: InputSnapshot | undefined
  physics?: AuthInputPhysics | undefined
}): string[] {
  const active = new Set<string>(physics ? physics.input_data : ['block_breaking_delay_enabled', 'vertical_collision'])
  if (teleported && !physics) active.add('handled_teleport')
  if (missed) active.add('missed_swing')
  if (startsUse) active.add('start_using_item')
  if (hasBlockAction) active.add('block_action')
  if (hasItemInteract) active.add('item_interact')
  if (hasRequest) active.add('item_stack_request')
  if (input && !physics) {
    const { held, pressedEdges = {}, raw } = input
    if (held.forward) active.add('up')
    if (held.back) active.add('down')
    if (held.left) active.add('left')
    if (held.right) active.add('right')
    if (held.forward && held.left) active.add('up_left')
    if (held.forward && held.right) active.add('up_right')
    if (held.jump) active.add('jumping')
    if (held.sneak) active.add('sneaking')
    if (held.sprint) active.add('sprinting')
    if (pressedEdges.jump) active.add('jump_down')
    if (pressedEdges.sneak) active.add('sneak_down')
    if (pressedEdges.sprint) active.add('sprint_down')
    for (const [name, on] of Object.entries(raw ?? {})) if (on) active.add(name)
  }
  // in the order of the bits, also where they are a list
  return [...version.inputFlags].filter(flag => {
    const since = FLAG_SINCE_PROTOCOL[flag]
    return active.has(flag) && (since === undefined || version.protocol >= since)
  })
}

function moveVectorOf (held: InputSnapshot['held'] | undefined): { x: number, z: number } {
  if (!held) return { x: 0, z: 0 }
  const x = Number(held.left) - Number(held.right)
  const z = Number(held.forward) - Number(held.back)
  const len = Math.hypot(x, z)
  return len > 1 ? { x: x / len, z: z / len } : { x, z }
}

const RELEASED = {
  ascend: false, descend: false, north_jump: false, jump_down: false, sprint_down: false, change_height: false, jumping: false,
  auto_jumping_in_water: false, sneaking: false, sneak_down: false, up: false, down: false, left: false, right: false, up_left: false, up_right: false,
  want_up: false, want_down: false, want_down_slow: false, want_up_slow: false, sprinting: false, sneak_toggle_down: false, persist_sneak: false,
  handled_teleport: false, item_interact: false, item_stack_request: false, block_action: false, client_predicted_vehicle: false
}

function facing (pitch: number, yaw: number): Vec3 {
  const [p, y] = [pitch * Math.PI / 180, yaw * Math.PI / 180]
  return { x: -Math.sin(y) * Math.cos(p), y: -Math.sin(p), z: Math.cos(y) * Math.cos(p) }
}
