import { isHotbarSlot } from '../../protocol/enums.ts'
import type { Handler } from './handler.ts'

/** Server-selected hotbar slot for the local player. */
export const mobEquipment: Handler<'mob_equipment'> = ({ player }, packet) => {
  if (BigInt(packet.runtime_entity_id) !== player.entityId) return
  const window = packet.window_id ?? packet.windows_id
  if ((window === 'inventory' || window === 0) && isHotbarSlot(packet.selected_slot)) player.selected = packet.selected_slot
}
