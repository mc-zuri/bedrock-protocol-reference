// The blocks around the player, and what the player does to them.
import type { Client } from './client.ts'
import { SwingSource } from '../protocol/codecs/animate.ts'
import { BlockFace, BlockLayer } from '../protocol/enums.ts'
import type { NBT, Vec3 } from '../protocol/packets.ts'
import { blockKey, blockName, runtimeIdAt } from '../state/world.ts'
import { add, directionOf, middleOf } from './look.ts'
import type { Digging } from '../state/player.ts'

export class World {
  private readonly client: Client

  constructor (client: Client) { this.client = client }

  /** The name and the states of a block, such as "oak_log[pillar_axis=x]"; undefined where the server has not sent it yet. */
  blockAt (position: Vec3, layer: BlockLayer = BlockLayer.Normal): string | undefined {
    const id = this.runtimeIdAt(position, layer)
    return id === undefined ? undefined : blockName(this.client.state.world, id)
  }

  runtimeIdAt (position: Vec3, layer: BlockLayer = BlockLayer.Normal): number | undefined { return runtimeIdAt(this.client.state.world, position, layer) }

  /** What a sign, a chest and so on has besides its states. */
  blockEntityAt (position: Vec3): NBT | undefined { return this.client.state.world.blockEntities.get(blockKey(position)) }

  /** Breaks a block with what is in the hand, and waits until it is gone. */
  async dig (position: Vec3, face: BlockFace = BlockFace.Up): Promise<void> {
    const { client } = this, { player, world: { breaking } } = client.state, key = blockKey(position), block = this.blockAt(position)
    if (!block || block === 'air') throw new Error(`There is no block at ${key}`)
    if (player.digging) throw new Error(`The player digs already, at ${blockKey(player.digging.position)}`)
    client.interaction.lookAt(add(position, middleOf(face)))
    breaking.delete(key)
    const is = (stage: Digging['stage']) => { player.digging = { position, face, stage } }
    const isGoing = () => player.digging?.stage === 'go on'
    const gone = () => this.blockAt(position) !== block
    try {
      if (player.gameMode === 'creative') is('at once')
      else {
        is('start')
        await client.until(() => gone() || breaking.has(key), `the server to say how hard ${block} is`)
        let left = Math.ceil(1 / (breaking.get(key) || 1))
        await client.until(() => gone() || --left <= 0, block, Infinity)
        if (!gone()) is('end')
      }
      await client.until(gone, `${block} to break`)
    } finally {
      if (isGoing()) is('let go')
    }
  }

  /** Places the block in the hand against a face of another one, and gives where it is. */
  async place (against: Vec3, face: BlockFace = BlockFace.Up): Promise<Vec3> {
    // grass and water give way to the block
    const places = [add(against, directionOf(face)), against], before = places.map(place => this.runtimeIdAt(place))
    this.client.interaction.clickBlock(against, face, SwingSource.Build)
    return await this.client.until(() => places.find((place, i) => this.runtimeIdAt(place) !== before[i]), `a block at ${blockKey(places[0]!)}`)
  }
}
