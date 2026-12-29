import type { Handler } from './handler.ts'
import { windowTypeOf } from './window-type.ts'
import { compoundsIn, numberIn } from '../../protocol/nbt.ts'
import { openedEntity } from '../unique-id.ts'

/** Opens the screen of a horse. Its first slots are for what it wears: 0 is a saddle and 1 armor, and a llama has only the last. */
export const updateEquipment: Handler<'update_equipment'> = (state, packet) => {
  const equips = compoundsIn(packet.inventory.value['slots']).map(slot => numberIn(slot['slotNumber']) ? 'armor' : 'saddle')
  state.inventory.clear('open')
  state.screen.window = { id: packet.window_id, type: windowTypeOf(packet.window_type), ...openedEntity(state, packet.entity_id), data: {}, equips, filled: false }
}
