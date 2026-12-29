import { shortName } from '../../protocol/items.ts'
import type { Handler } from './handler.ts'
import { metadataIn } from './set_entity_data.ts'

export const addEntity: Handler<'add_entity'> = ({ entities, player }, packet) => {
  const id = packet.runtime_id ?? packet.runtime_entity_id
  const uniqueId = packet.unique_id ?? packet.entity_id_self
  if (id === undefined || uniqueId === undefined) return
  const { x = 0, y = 0, z = 0 } = packet.position ?? packet, { speed_x: sx = 0, speed_y: sy = 0, speed_z: sz = 0 } = packet
  entities.set(BigInt(id), {
    type: shortName(packet.entity_type),
    uniqueId,
    position: { x, y, z },
    start: { x, y, z },
    rotation: { pitch: packet.pitch, yaw: packet.yaw, headYaw: packet.head_yaw },
    velocity: packet.velocity ?? { x: sx, y: sy, z: sz },
    onGround: false,
    attributes: new Map(packet.attributes.map(({ name, value }) => [name, value])),
    metadata: metadataIn(packet.metadata),
    since: player.tick
  })
}
