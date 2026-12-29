import { compoundIn, compoundsIn } from '../../protocol/nbt.ts'
import type { Handler } from './handler.ts'
import { windowTypeOf } from './window-type.ts'
import { openedEntity } from '../unique-id.ts'

/** Opens a villager's screen. */
export const updateTrade: Handler<'update_trade'> = (state, packet) => {
  state.screen.window = { id: packet.window_id, type: windowTypeOf(packet.window_type), ...openedEntity(state, packet.villager_unique_id), data: {}, filled: false }
  state.screen.offers = compoundsIn(compoundIn(packet.offers)?.['Recipes'])
}
