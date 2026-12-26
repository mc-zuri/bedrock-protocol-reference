import type { PacketsOut } from '../packets.ts'
import type { Window } from '../../state/screen.ts'

/** The client does not say which type of screen it closes. */
export const containerClose = ({ id }: Window): PacketsOut['container_close'] => ({ window_id: id, window_type: 'none', server: false })
