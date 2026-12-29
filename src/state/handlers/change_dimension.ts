import { toDimension } from '../../protocol/enums.ts'
import { EYE_HEIGHT } from '../player.ts'
import type { Handler } from './handler.ts'

const f = Math.fround

/** Another world: nothing of the last one is left but the blobs. The position is of the feet, also where the server names the eyes. */
export const changeDimension: Handler<'change_dimension'> = ({ world, player }, { dimension, position: { x, y, z }, loading_screen_id: screen }) => {
  world.dimension = toDimension(dimension)
  for (const known of [world.columns, world.air, world.loaded, world.unread, world.blockEntities, world.breaking, world.viewers, world.falling, world.changed]) known.clear()
  world.waiting = []
  world.wanted = []
  player.position = { x, y: f(f(y) + f(EYE_HEIGHT)), z }
  player.velocity = { x: 0, y: 0, z: 0 }
  player.travel = { screen, arrived: false, stage: 'new' }
}
