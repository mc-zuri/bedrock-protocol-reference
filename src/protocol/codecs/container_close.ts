import type { PacketsOut, WindowId, WindowType } from '../packets.ts'

/** The client does not say which type of screen it closes, nor its id when it is a villager's. */
export const containerClose = ({ id, type }: { readonly id: WindowId, readonly type: WindowType }): PacketsOut['container_close'] => ({ window_id: type === 'trading' ? 'none' : id, window_type: 'none', server: false })
