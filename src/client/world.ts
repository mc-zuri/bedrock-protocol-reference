// The blocks around the player.
import type { Client } from './client.ts'
import type { NBT, Vec3 } from '../protocol/packets.ts'
import { blockKey, blockName, runtimeIdAt } from '../state/world.ts'

export class World {
  private readonly client: Client

  constructor (client: Client) { this.client = client }

  /** The name and the states of a block, such as "oak_log[pillar_axis=x]"; undefined where the server has not sent it yet. */
  blockAt (position: Vec3, layer = 0): string | undefined {
    const id = this.runtimeIdAt(position, layer)
    return id === undefined ? undefined : blockName(this.client.state.world, id)
  }

  runtimeIdAt (position: Vec3, layer = 0): number | undefined { return runtimeIdAt(this.client.state.world, position, layer) }

  /** What a sign, a chest and so on has besides its states. */
  blockEntityAt (position: Vec3): NBT | undefined { return this.client.state.world.blockEntities.get(blockKey(position)) }
}
