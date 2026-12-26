import type { Handler } from './handler.ts'

export const addEntity: Handler<'add_entity'> = ({ entities }, packet) => {
  const id = packet.runtime_id ?? packet.runtime_entity_id
  const uniqueId = packet.unique_id ?? packet.entity_id_self
  if (id === undefined || uniqueId === undefined) return
  const { x = 0, y = 0, z = 0 } = packet.position ?? packet
  entities.set(BigInt(id), { type: packet.entity_type, uniqueId, position: { x, y, z } })
}
