import type { PacketsIn, Vec3 } from '../../protocol/packets.ts'
import type { Handler } from './handler.ts'
import { getUp, lieDown } from '../bed.ts'

/** The bit of `player_flags`. */
const SLEEPS = 2

type Metadata = PacketsIn['set_entity_data']['metadata']

export const metadataIn = (entries: Metadata): Map<string, unknown> => new Map(entries.map(({ key, value }) => [String(key), value]))

/** Local player actor flags and bounding box height restated by the server in `set_entity_data`. */
export const setEntityData: Handler<'set_entity_data'> = (state, packet) => {
  const { player, entities } = state
  const id = BigInt(packet.runtime_entity_id), entity = entities.get(id)
  for (const [key, value] of entity ? metadataIn(packet.metadata) : []) entity!.metadata.set(key, value)
  if (id !== player.entityId) return
  for (const [key, value] of metadataIn(packet.metadata)) player.metadata.set(key, value)
  const inBed = metadataIn(packet.metadata).get('player_flags'), bed = player.metadata.get('player_bed_position') as Vec3 | undefined
  if (typeof inBed === 'number') {
    if (!(inBed & SLEEPS)) getUp(state)
    else if (bed && !player.bed) lieDown(state, bed)
  }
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
