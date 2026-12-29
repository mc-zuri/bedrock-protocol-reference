import { columnKey } from '../world.ts'
import type { Handler } from './handler.ts'

/** The server no longer says what changes outside of this area, which is in blocks. */
export const networkChunkPublisherUpdate: Handler<'network_chunk_publisher_update'> = ({ world }, { coordinates, radius }) => {
  const [x, z, far] = [coordinates.x >> 4, coordinates.z >> 4, Math.ceil(radius / 16) + 1]
  const evicted = new Set<string>()
  for (const [key, column] of world.columns) {
    if (Math.max(Math.abs(column.x - x), Math.abs(column.z - z)) <= far) continue
    world.columns.delete(key)
    world.air.delete(key)
    world.loaded.delete(key)
    evicted.add(key)
  }
  if (!evicted.size) return
  for (const blocks of [world.blockEntities, world.breaking, world.viewers]) {
    for (const key of [...blocks.keys()]) {
      const [bx, , bz] = key.split(' ').map(Number)
      if (evicted.has(columnKey(bx! >> 4, bz! >> 4))) blocks.delete(key)
    }
  }
}
