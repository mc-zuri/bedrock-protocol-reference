import { runtimeId } from './runtime-id.ts'
import { BlockFace } from '../enums.ts'
import type { Context } from '../items.ts'
import type { PacketsOut, Vec3 } from '../packets.ts'

const ZERO: Vec3 = { x: 0, y: 0, z: 0 }

export interface PlayerActionContext {
  readonly player: { readonly entityId: bigint }
  readonly globals: Pick<Context, 'version'>
}

/** Goes with a click on a block before 1.19; undefined on a version that has no such action. */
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

/** The client is ready in another dimension. */
export const dimensionChangeAck = (state: PlayerActionContext): PacketsOut['player_action'] =>
  ({ runtime_entity_id: runtimeId(state.player.entityId, state.globals), action: 'dimension_change_ack', position: ZERO, result_position: ZERO, face: BlockFace.Down })
