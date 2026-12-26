import type { PacketsOut, Vec3 } from '@bedrock-reference/core'
import type { Context, State } from '../state.ts'
import { runtimeId } from './runtime-id.ts'

/** Goes with a click on a block before 1.19; undefined on a version that has no such action. */
export function interactBlock (state: State, context: Context, { position, face }: { position: Vec3, face: number }): PacketsOut['player_action'] | undefined {
  const { interactAction } = context.version
  return interactAction === undefined ? undefined : { runtime_entity_id: runtimeId(state.entityId, context), action: interactAction, position, face }
}
