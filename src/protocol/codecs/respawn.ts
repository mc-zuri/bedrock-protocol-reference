import { runtimeId } from './runtime-id.ts'
import type { PlayerActionContext } from './player_action.ts'
import type { PacketsOut } from '../packets.ts'

/** The player wants to live again: 2 is "the client is ready". */
export const askRespawn = ({ player, globals }: PlayerActionContext): PacketsOut['respawn'] =>
  ({ position: { x: 0, y: 0, z: 0 }, x: 0, y: 0, z: 0, state: 2, runtime_entity_id: runtimeId(player.entityId, globals) })
