import type { Handler } from './handler.ts'

/** The server no longer says what changes outside of this area, which is in blocks. */
export const networkChunkPublisherUpdate: Handler<'network_chunk_publisher_update'> = ({ coordinates, radius }, state) => {
  const [x, z, far] = [coordinates.x >> 4, coordinates.z >> 4, Math.ceil(radius / 16) + 1]
  for (const [key, column] of state.columns) {
    if (Math.max(Math.abs(column.x - x), Math.abs(column.z - z)) <= far) continue
    state.columns.delete(key)
    state.air.delete(key)
  }
}
