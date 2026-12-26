import type { Handler } from './handler.ts'

/** Another world: nothing of the last one is left but the blobs. */
export const changeDimension: Handler<'change_dimension'> = ({ world }, { dimension }) => {
  world.dimension = dimension
  for (const known of [world.columns, world.air, world.blockEntities, world.breaking, world.viewers, world.falling]) known.clear()
  world.waiting = []
  world.wanted = []
}
