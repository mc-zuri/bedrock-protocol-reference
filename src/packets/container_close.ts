import type { PacketsOut } from '../protocol/index.ts'
import type { Window } from '../state.ts'

/** The client does not say which type of screen it closes. */
export const containerClose = ({ id }: Window): PacketsOut['container_close'] => ({ window_id: id, window_type: 'none', server: false })
