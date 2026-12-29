// Looks for blocks among the ones that the client has.
import type { Vec3 } from '../protocol/packets.ts'
import { blockName, columnKey, runtimeIdAt, type WorldState } from './world.ts'

/** A name such as "oak_log" (or "oak_log[pillar_axis=y]"), an expression for the name without its states, or a test of the name with them. */
export type BlockMatch = string | RegExp | ((block: string) => boolean)

export function matcher (match: BlockMatch): (block: string) => boolean {
  if (typeof match === 'function') return match
  const bare = (block: string) => block.replace(/\[.*/, '')
  return typeof match === 'string' ? block => block === match || bare(block) === match : block => match.test(bare(block))
}

const SIDE = 16
const range = (from: number, to: number): number[] => Array.from({ length: to - from + 1 }, (_, i) => from + i)

/** The blocks that match, up to `distance` from the block that `around` is in, the nearest first. */
export function findBlocks (world: WorldState, match: BlockMatch, around: Vec3, distance: number): Vec3[] {
  const test = matcher(match), known = new Map<number, boolean>(), found: Array<{ at: Vec3, far: number }> = []
  const [x, y, z] = [Math.floor(around.x), Math.floor(around.y), Math.floor(around.z)]
  const matches = (id: number | undefined): boolean => {
    if (id === undefined) return false
    const seen = known.get(id) ?? (world.registry.blockStatesByStateId[id] !== undefined && test(blockName(world, id)))
    known.set(id, seen)
    return seen
  }
  const air = matches(world.registry.blocksByName['air']?.defaultState), sections = (at: number) => range((at - distance) >> 4, (at + distance) >> 4)
  for (const cx of sections(x)) for (const cz of sections(z)) {
    const column = world.columns.get(columnKey(cx, cz))
    if (!column) continue
    for (const cy of sections(y)) {
      const section = column.getSection({ y: cy * SIDE })
      // its palette says at once that a section has none of them
      if (section ? !section.palette[0]?.some(({ stateId }) => matches(stateId)) : !air) continue
      for (const bx of range(cx * SIDE, cx * SIDE + 15)) for (const by of range(cy * SIDE, cy * SIDE + 15)) for (const bz of range(cz * SIDE, cz * SIDE + 15)) {
        const at = { x: bx, y: by, z: bz }, far = Math.hypot(bx - x, by - y, bz - z)
        if (far <= distance && matches(runtimeIdAt(world, at))) found.push({ at, far })
      }
    }
  }
  return found.sort((a, b) => a.far - b.far).map(({ at }) => at)
}
