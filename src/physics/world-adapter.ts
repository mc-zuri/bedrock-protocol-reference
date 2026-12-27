// Adapts WorldState + prismarine-block to the EngineWorld interface expected by prismarine-physics.
import prismarineBlock from 'prismarine-block'
import type { EngineBlock } from './prismarine-block.d.ts'
import type { EngineWorld } from './prismarine-physics.d.ts'
import { Vec3 } from 'vec3'
import { BlockLayer } from '../protocol/enums.ts'
import { columnKey, runtimeIdAt, type WorldState } from '../state/world.ts'

const LIQUID = /water|lava/

/** Whether the chunk column containing `pos` has been loaded (and is not still waiting for pre-1.18 column blobs). */
export function columnLoaded (world: WorldState, pos: { readonly x: number, readonly z: number }): boolean {
  const cx = Math.floor(pos.x) >> 4, cz = Math.floor(pos.z) >> 4
  if (!world.columns.has(columnKey(cx, cz))) return false
  return !world.waiting.some(
    w => w.kind === 'column' && w.packet.x === cx && w.packet.z === cz && w.packet.sub_chunk_count >= 0 && w.packet.highest_subchunk_count === undefined
  )
}

/** Creates an EngineWorld backed by `world`, caching prismarine-block prototypes by runtime state id and attaching layer-1 liquid. */
export function createWorldAdapter (world: WorldState): EngineWorld {
  const Block = prismarineBlock(world.registry)
  const cache = new Map<number, EngineBlock>()

  const blockOf = (stateId: number): EngineBlock => {
    let block = cache.get(stateId)
    if (!block) {
      block = Block.fromStateId(stateId, 0)
      cache.set(stateId, block)
    }
    return block
  }

  return {
    getBlock (pos) {
      const at = { x: Math.floor(pos.x), y: Math.floor(pos.y), z: Math.floor(pos.z) }
      const stateId = runtimeIdAt(world, at, BlockLayer.Normal)
      if (stateId === undefined) return null
      const block = Object.assign(Object.create(blockOf(stateId)) as EngineBlock, { position: new Vec3(at.x, at.y, at.z) })
      const second = world.columns.get(columnKey(at.x >> 4, at.z >> 4))?.getBlockStateId({ x: at.x & 15, y: at.y, z: at.z & 15, l: BlockLayer.Liquid })
      const liquid = second === undefined ? undefined : blockOf(second)
      if (liquid && LIQUID.test(liquid.name)) block.liquid = liquid
      return block
    }
  }
}
