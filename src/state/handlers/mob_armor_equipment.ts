import type { Handler } from './handler.ts'

const PARTS = [['helmet', 'head'], ['chestplate', 'chest'], ['leggings', 'legs'], ['boots', 'feet'], ['body', 'body']] as const

/** What another entity wears. */
export const mobArmorEquipment: Handler<'mob_armor_equipment'> = ({ entities, globals }, packet) => {
  const entity = entities.get(BigInt(packet.runtime_entity_id))
  if (!entity) return
  const { mainhand, offhand } = entity.equipment ?? {}
  entity.equipment = { ...(mainhand && { mainhand }), ...(offhand && { offhand }) }
  for (const [part, slot] of PARTS) {
    const item = globals.items.read(packet[part])
    if (item) entity.equipment[slot] = item
  }
}
