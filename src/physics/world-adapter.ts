// Adapts WorldState + prismarine-block to the EngineWorld interface expected by prismarine-physics.
import prismarineBlock from 'prismarine-block'
import type { EngineBlock } from './prismarine-block.d.ts'
import type { EngineWorld } from './prismarine-physics.d.ts'
import { Vec3 } from 'vec3'
import { BlockLayer } from '../protocol/enums.ts'
import { numberIn, stringIn } from '../protocol/nbt.ts'
import { blockKey, columnKey, runtimeIdAt, type WorldState } from '../state/world.ts'

const LIQUID = /water|lava/

/**
 * Creates an EngineWorld backed by `world`, caching prismarine-block prototypes by runtime state id and attaching layer-1 liquid.
 * A section that the server has not sent is not air: it is a floor under `feet`, so that the player stands where it is until it comes.
 * One that is `unread` is solid, and pushes the player out.
 */
export function createWorldAdapter (world: WorldState, feet: () => number = () => -Infinity): Pick<EngineWorld, 'getBlock'> & Required<Pick<EngineWorld, 'pistonProgress'>> {
  const Block = prismarineBlock(world.registry)
  const cache = new Map<number, EngineBlock>()

  const blockOf = (stateId: number): EngineBlock => {
    let block = cache.get(stateId)
    if (!block) {
      block = Block.fromStateId(stateId, 0)
      // what has a shape collides: prismarine-block calls snow layers 'empty'
      block.boundingBox = block.shapes?.length ? 'block' : 'empty'
      cache.set(stateId, block)
    }
    return block
  }

  return {
    pistonProgress (x, y, z) {
      const nbt = world.blockEntities.get(blockKey({ x, y, z }))
      return stringIn(nbt?.value['id']) === 'PistonArm' ? numberIn(nbt?.value['Progress']) : undefined
    },
    getBlock (pos) {
      const at = { x: Math.floor(pos.x), y: Math.floor(pos.y), z: Math.floor(pos.z) }
      const unread = world.unread.get(columnKey(at.x >> 4, at.z >> 4))?.has(at.y >> 4) === true
      const stateId = unread ? undefined : runtimeIdAt(world, at, BlockLayer.Normal)
      if (stateId === undefined) {
        const { minCY = -Infinity, maxCY = Infinity } = world.columns.get(columnKey(at.x >> 4, at.z >> 4)) ?? {}
        const floor = world.registry.blocksByName['bedrock']?.defaultState
        if (floor === undefined || (at.y >= Math.floor(feet()) && !unread) || at.y >> 4 < minCY || at.y >> 4 >= maxCY) return null
        return Object.assign(Object.create(blockOf(floor)) as EngineBlock, { position: new Vec3(at.x, at.y, at.z) })
      }
      const block = Object.assign(Object.create(blockOf(stateId)) as EngineBlock, { position: new Vec3(at.x, at.y, at.z) })
      const second = world.columns.get(columnKey(at.x >> 4, at.z >> 4))?.getBlockStateId({ x: at.x & 15, y: at.y, z: at.z & 15, l: BlockLayer.Liquid })
      const liquid = second === undefined ? undefined : blockOf(second)
      if (liquid && LIQUID.test(liquid.name)) block.liquid = liquid
      return block
    }
  }
}
