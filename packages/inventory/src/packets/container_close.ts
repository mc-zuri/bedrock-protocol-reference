import type { PacketsOut } from '@bedrock-reference/core'
import type { Window } from '../state.ts'

/** The client does not say which type of screen it closes. */
export const containerClose = ({ id }: Window): PacketsOut['container_close'] => ({ window_id: id, window_type: 'none', server: false })
