import type { PacketsOut } from '../packets.ts'

/** Goes before and after a request that puts down what is on the cursor. */
export const cursorDrag = (state: 'start' | 'stop'): PacketsOut['serverbound_cursor_item_drag'] => ({ state })
