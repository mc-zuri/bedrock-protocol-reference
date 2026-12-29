import type { Handler } from './handler.ts'
import { metadataIn } from './set_entity_data.ts'

/** An item that lies in the world. */
export const addItemEntity: Handler<'add_item_entity'> = ({ entities, globals, player }, packet) => {
  const { x = 0, y = 0, z = 0 } = packet.position ?? packet, { speed_x: sx = 0, speed_y: sy = 0, speed_z: sz = 0 } = packet
  const item = globals.items.read(packet.item)
  entities.set(BigInt(packet.runtime_entity_id), {
    type: 'minecraft:item',
    uniqueId: packet.entity_id_self,
    position: { x, y, z },
    start: { x, y, z },
    rotation: { pitch: 0, yaw: 0, headYaw: 0 },
    velocity: packet.velocity ?? { x: sx, y: sy, z: sz },
    onGround: false,
    attributes: new Map(),
    metadata: metadataIn(packet.metadata),
    since: player.tick,
    ...(item && { item }),
    ...(packet.is_from_fishing && { fished: true })
  })
}
