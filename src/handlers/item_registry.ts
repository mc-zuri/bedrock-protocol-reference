import type { Handler } from './handler.ts'

/** From 1.21.60 the items come here, not in start_game. */
export const itemRegistry: Handler<'item_registry'> = (packet, _state, { items }) => { items.register(packet.itemstates) }
