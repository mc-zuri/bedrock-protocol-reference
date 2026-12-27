import type { Handler } from './handler.ts'

/** Local player actor flags and bounding box height restated by the server in `set_entity_data`. */
export const setEntityData: Handler<'set_entity_data'> = ({ player }, packet) => {
  if (BigInt(packet.runtime_entity_id) !== player.entityId) return
  for (const entry of packet.metadata) {
    if (entry.key === 'boundingbox_height' && typeof entry.value === 'number') {
      player.boundingBoxHeight = entry.value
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
