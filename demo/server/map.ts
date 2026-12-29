// The map: the highest block of each place in a column.
import { Dimension } from '../../src/index.ts'
import { blockState, type WorldState } from '../../src/state/index.ts'
import type { MapColumn } from '../shared/messages.ts'

const AIR = /^(minecraft:)?(air|cave_air|void_air|structure_void|light_block.*)$/

/** Where the search is by the nether's roof. */
const ABOVE = 0, INSIDE = 1, UNDER = 2

/** Undefined for a column that is not there. */
export function mapOf (world: WorldState, x: number, z: number): MapColumn | undefined {
  const column = world.columns.get(`${x} ${z}`)
  if (!column) return undefined
  const names: string[] = [], tops = Array<number>(256).fill(-1), heights = Array<number>(256).fill(0), kinds = new Map<number, number>()
  /** Its place in `names`, or -1 for air. */
  const kindOf = (id: number): number => {
    let kind = kinds.get(id)
    if (kind === undefined) {
      const { name } = blockState(world, id)
      kind = AIR.test(name) ? -1 : names.push(name.replace('minecraft:', '')) - 1
      kinds.set(id, kind)
    }
    return kind
  }
  // over the nether is a roof: its map is what is under it
  const roof = world.dimension === Dimension.Nether ? new Uint8Array(256).fill(ABOVE) : undefined
  const air = (i: number) => { if (roof?.[i] === INSIDE) roof[i] = UNDER }
  let left = 256
  for (let section = column.maxCY - 1; section >= column.minCY && left; section--) {
    if (!column.getSection({ y: section * 16 })) {
      for (let i = 0; i < 256; i++) air(i)
      continue
    }
    for (let y = section * 16 + 15; y >= section * 16 && left; y--) {
      for (let i = 0; i < 256; i++) {
        if (tops[i] !== -1) continue
        const id = column.getBlockStateId({ x: i & 15, y, z: i >> 4 }), kind = id === undefined ? -1 : kindOf(id)
        if (kind === -1) {
          air(i)
          continue
        }
        if (roof && roof[i] !== UNDER) {
          roof[i] = INSIDE
          continue
        }
        tops[i] = kind
        heights[i] = y
        left--
      }
    }
  }
  return { x, z, names, tops, heights }
}
