import type { PacketsOut } from '../packets.ts'

export interface NpcAnswer { readonly entityId: bigint, readonly scene: string, /** Or the number of the button that is pressed, from 0. */ readonly does: 'open' | 'close' | number }

/** minecraft-data has the number of the button as the name of an action. */
const NUMBERS = ['set_actions', 'execute_action', 'execute_closing_commands', 'set_name', 'set_skin', 'set_interact_text', 'execute_opening_commands'] as const
const REQUESTS = { open: 'execute_opening_commands', close: 'execute_closing_commands' } as const

export function npcRequest ({ entityId, scene, does }: NpcAnswer): PacketsOut['npc_request'] {
  const pressed = typeof does === 'number'
  return { runtime_entity_id: entityId, request_type: pressed ? 'execute_action' : REQUESTS[does], command: '', action_type: pressed ? NUMBERS[does] ?? does : NUMBERS[0], scene_name: scene }
}

/** The number of the button in what a client has sent. */
export const npcButton = ({ action_type: action }: { action_type?: string | number | undefined }): number => typeof action === 'number' ? action : NUMBERS.findIndex(name => name === action)
