import type { Handler } from './handler.ts'

/** The bar of a boss comes or goes: the client answers it when it knows the entity. */
export const bossEvent: Handler<'boss_event'> = ({ player, entities }, packet) => {
  const id = 'target_entity_id' in packet ? packet.target_entity_id : packet.boss_entity_id
  if ((packet.type !== 'show_bar' && packet.type !== 'hide_bar') || id === undefined) return
  if (entities.values().some(({ uniqueId }) => uniqueId === BigInt(id))) player.bosses.push({ id: BigInt(id), title: String(packet.title ?? ''), shown: packet.type === 'show_bar' })
}
