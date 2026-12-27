import { runtimeId } from './runtime-id.ts'
import type { BlockFace } from '../enums.ts'
import type { Context } from '../items.ts'
import type { PacketsOut, Vec3 } from '../packets.ts'

export interface PlayerActionContext {
  readonly player: { readonly entityId: bigint }
  readonly globals: Pick<Context, 'version'>
}

/** Goes with a click on a block before 1.19; undefined on a version that has no such action. */
export function interactBlock (state: PlayerActionContext, { position, face }: { position: Vec3, face: BlockFace }): PacketsOut['player_action'] | undefined {
  if (!state.globals.version.interactBlock) return undefined
  return { runtime_entity_id: runtimeId(state.player.entityId, state.globals), action: 'interact_block', position, face }
}
