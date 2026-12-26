import type { Handler } from './handler.ts'

/** Another world: nothing of the last one is left but the blobs. */
export const changeDimension: Handler<'change_dimension'> = ({ dimension }, state) => {
  state.dimension = dimension
  for (const known of [state.columns, state.air, state.blockEntities, state.breaking, state.viewers, state.falling]) known.clear()
  state.waiting = []
  state.wanted = []
}
