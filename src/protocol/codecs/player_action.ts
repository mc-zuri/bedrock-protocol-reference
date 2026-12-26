import { runtimeId } from './runtime-id.ts'
import type { PacketsOut, Vec3 } from '../packets.ts'
import type { ClientState } from '../../state/state.ts'

/** Goes with a click on a block before 1.19; undefined on a version that has no such action. */
export function interactBlock (state: ClientState, { position, face }: { position: Vec3, face: number }): PacketsOut['player_action'] | undefined {
  if (!state.globals.version.interactBlock) return undefined
  return { runtime_entity_id: runtimeId(state.player.entityId, state.globals), action: 'interact_block', position, face }
}
