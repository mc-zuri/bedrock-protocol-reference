import type { PacketsIn, Vec3 } from '../../protocol/packets.ts'
import type { Handler } from './handler.ts'

type Metadata = PacketsIn['set_entity_data']['metadata']

export const metadataIn = (entries: Metadata): Map<string, unknown> => new Map(entries.map(({ key, value }) => [String(key), value]))

/** Local player actor flags and bounding box height restated by the server in `set_entity_data`. */
export const setEntityData: Handler<'set_entity_data'> = ({ player, entities }, packet) => {
  const id = BigInt(packet.runtime_entity_id), entity = entities.get(id)
  for (const [key, value] of entity ? metadataIn(packet.metadata) : []) entity!.metadata.set(key, value)
  if (id !== player.entityId) return
  for (const [key, value] of metadataIn(packet.metadata)) player.metadata.set(key, value)
  for (const entry of packet.metadata) {
    if (entry.key === 'boundingbox_height' && typeof entry.value === 'number') {
      player.boundingBoxHeight = entry.value
    } else if (entry.key === 'rider_seat_position') {
      player.seat = entry.value as Vec3
    } else if ((entry.key === 'flags' || entry.key === 'flags_extended') && typeof entry.value === 'object' && entry.value !== null) {
      const bits = entry.value as Record<string, unknown>
      if (typeof bits['sneaking'] === 'boolean') player.flags.sneaking = bits['sneaking']
      if (typeof bits['sprinting'] === 'boolean') player.flags.sprinting = bits['sprinting']
      if (typeof bits['gliding'] === 'boolean') player.flags.gliding = bits['gliding']
      if (typeof bits['swimming'] === 'boolean') player.flags.swimming = bits['swimming']
      if (typeof bits['spin_attack'] === 'boolean') player.flags.spinAttack = bits['spin_attack']
      if (typeof bits['crawling'] === 'boolean') player.flags.crawling = bits['crawling']
    }
  }
}
