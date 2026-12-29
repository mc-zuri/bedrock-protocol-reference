import type { Handler } from './handler.ts'

/** What another entity wears. */
export const mobArmorEquipment: Handler<'mob_armor_equipment'> = ({ entities, globals }, packet) => {
  const entity = entities.get(BigInt(packet.runtime_entity_id))
  if (!entity) return
  const { hand, offhand } = entity.equipment ?? {}
  entity.equipment = { ...(hand && { hand }), ...(offhand && { offhand }) }
  for (const part of ['helmet', 'chestplate', 'leggings', 'boots', 'body'] as const) {
    const item = globals.items.read(packet[part])
    if (item) entity.equipment[part] = item
  }
}
