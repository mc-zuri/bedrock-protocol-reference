import { compoundIn, compoundsIn } from '../../protocol/nbt.ts'
import type { Handler } from './handler.ts'
import { windowTypeOf } from './window-type.ts'

/** Opens a villager's screen. */
export const updateTrade: Handler<'update_trade'> = (state, packet) => {
  state.screen.window = { id: packet.window_id, type: windowTypeOf(packet.window_type), entityId: packet.villager_unique_id, data: {}, filled: false }
  state.screen.offers = compoundsIn(compoundIn(packet.offers)?.['Recipes'])
}
