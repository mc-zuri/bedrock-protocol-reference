import type { Vec3 } from '../../protocol/packets.ts'
import type { Handler } from './handler.ts'

/** A coordinate that stands for no position. */
const NONE = -2147483648
const known = (position: Vec3): Vec3 | undefined => position.x === NONE ? undefined : position

/** Where the player comes back, or everybody without a point of its own: for both the position is in `player_position`, and in `world_position` is the bed. */
export const setSpawnPosition: Handler<'set_spawn_position'> = ({ environment }, { spawn_type: type, player_position, world_position, dimension }) => {
  const position = known(player_position), block = known(world_position)
  environment[type === 'world' ? 'worldSpawn' : 'spawn'] = position && { position, dimension, ...(block && { block }) }
}
