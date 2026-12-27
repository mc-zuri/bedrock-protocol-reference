import type { PacketsOut, WindowId } from '../packets.ts'

/** The client does not say which type of screen it closes. */
export const containerClose = ({ id }: { readonly id: WindowId }): PacketsOut['container_close'] => ({ window_id: id, window_type: 'none', server: false })
