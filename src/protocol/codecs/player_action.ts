import { runtimeId } from './runtime-id.ts'
import { BlockFace } from '../enums.ts'
import type { Context } from '../items.ts'
import type { PacketsOut, Vec3 } from '../packets.ts'

const ZERO: Vec3 = { x: 0, y: 0, z: 0 }

export interface PlayerActionContext {
  readonly player: { readonly entityId: bigint }
  readonly globals: Pick<Context, 'version'>
}

/** Goes with a click on a block that does something itself, such as a chest, before 1.19; undefined on a version that has no such action. */
export function interactBlock (state: PlayerActionContext, { position, face }: { position: Vec3, face: BlockFace }): PacketsOut['player_action'] | undefined {
  if (!state.globals.version.interactBlock) return undefined
  return { runtime_entity_id: runtimeId(state.player.entityId, state.globals), action: 'interact_block', position, face }
}

/** Sent before `click_block` from 1.19.1 on: names the clicked block and the adjacent block in front of `face`. */
export function startItemUseOn (state: PlayerActionContext, { position, result, face }: { position: Vec3, result: Vec3, face: BlockFace }): PacketsOut['player_action'] | undefined {
  if (!state.globals.version.itemUseActions) return undefined
  return { runtime_entity_id: runtimeId(state.player.entityId, state.globals), action: 'start_item_use_on', position, result_position: result, face }
}

/** Sent after `click_block` from 1.19.1 on to release the interaction. */
export function stopItemUseOn (state: PlayerActionContext, { position }: { position: Vec3 }): PacketsOut['player_action'] | undefined {
  if (!state.globals.version.itemUseActions) return undefined
  return { runtime_entity_id: runtimeId(state.player.entityId, state.globals), action: 'stop_item_use_on', position, result_position: ZERO, face: BlockFace.Down }
}

/** What the player begins and ends, by the flag of the input that says so from 1.16.210 on. */
const MOVES = {
  start_sprinting: 'start_sprint', stop_sprinting: 'stop_sprint', start_sneaking: 'start_sneak', stop_sneaking: 'stop_sneak',
  start_swimming: 'swimming', stop_swimming: 'stop_swimming', start_gliding: 'start_glide', stop_gliding: 'stop_glide', start_jumping: 'jump',
  stop_spin_attack: 'stop_spin_attack'
} as const

/** What the player begins and ends is an action where the input has no flag for it: all before 1.16.210, and the end of a spin until 1.21.50. */
export function moveActions (state: PlayerActionContext, flags: readonly string[]): Array<PacketsOut['player_action']> {
  return Object.entries(MOVES).filter(([flag]) => flags.includes(flag) && !state.globals.version.inputFlags.has(flag)).map(([, action]) =>
    ({ runtime_entity_id: runtimeId(state.player.entityId, state.globals), action, position: ZERO, result_position: ZERO, face: BlockFace.Down }))
}

/** A trident with Riptide takes the player with it: until 1.21.50 said before the trident is let go. */
export function startSpin (state: PlayerActionContext): PacketsOut['player_action'] | undefined {
  if (state.globals.version.inputFlags.has('start_spin_attack')) return undefined
  return { runtime_entity_id: runtimeId(state.player.entityId, state.globals), action: 'start_spin_attack', position: ZERO, result_position: ZERO, face: BlockFace.Down }
}

/** The player lives again. */
export const respawned = (state: PlayerActionContext): PacketsOut['player_action'] =>
  ({ runtime_entity_id: runtimeId(state.player.entityId, state.globals), action: 'respawn', position: ZERO, result_position: ZERO, face: -1 })

/** The client is ready in another dimension. */
export const sleeps = (state: PlayerActionContext, action: 'start_sleeping' | 'stop_sleeping'): PacketsOut['player_action'] =>
  ({ runtime_entity_id: runtimeId(state.player.entityId, state.globals), action, position: ZERO, result_position: ZERO, face: BlockFace.Down })

export const dimensionChangeAck = (state: PlayerActionContext): PacketsOut['player_action'] =>
  ({ runtime_entity_id: runtimeId(state.player.entityId, state.globals), action: 'dimension_change_ack', position: ZERO, result_position: ZERO, face: BlockFace.Down })
