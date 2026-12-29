import { isHotbarSlot } from '../../protocol/enums.ts'
import type { Handler } from './handler.ts'

/** The hotbar slot that the server selects for the player, or what another entity holds. */
export const mobEquipment: Handler<'mob_equipment'> = ({ entities, globals, player }, packet) => {
  const window = packet.window_id ?? packet.windows_id, id = BigInt(packet.runtime_entity_id)
  if (id === player.entityId) {
    if ((window === 'inventory' || window === 0) && isHotbarSlot(packet.selected_slot)) player.selected = packet.selected_slot
    return
  }
  const entity = entities.get(id)
  if (!entity) return
  const hand = window === 'offhand' ? 'offhand' : 'mainhand', item = globals.items.read(packet.item)
  entity.equipment = { ...entity.equipment }
  if (item) entity.equipment[hand] = item
  else delete entity.equipment[hand]
}
