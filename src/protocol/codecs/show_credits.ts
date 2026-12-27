import { runtimeId } from './runtime-id.ts'
import type { PlayerActionContext } from './player_action.ts'
import type { PacketsOut } from '../packets.ts'

/** The player has seen the credits, or has left them. */
export const creditsSeen = ({ player, globals }: PlayerActionContext): PacketsOut['show_credits'] => ({ runtime_entity_id: runtimeId(player.entityId, globals), status: 1 })
