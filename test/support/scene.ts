// A small building with all that takes care: halves, hinges, what hangs, what is turned and what a click changes.
import { decided, otherHalf } from '../../src/build/rules.ts'
import type { Side } from '../../src/build/directions.ts'
import { Structure } from '../../src/build/structure.ts'
import { add, directionOf } from '../../src/client/look.ts'
import type { BlockFace } from '../../src/protocol/enums.ts'
import { int, root, string, compound } from '../../src/protocol/nbt.ts'
import type { Vec3 } from '../../src/protocol/packets.ts'
import { blockKey, blockKind, columnAt, setBlock, type BlockKind, type WorldState } from '../../src/state/world.ts'
import { createState } from '../../src/state/state.ts'
import { globalsOf } from './fake.ts'

/** How a block was placed: on which face, where the player looked to, and what was changed then. */
interface How { face?: BlockFace, look?: Side, high?: boolean, more?: Record<string, string | number>, text?: string, color?: number }

const known = new WeakMap<object, Map<string, number>>()
/** The runtime id of a block with all of its states. */
export function runtimeIdOf (world: WorldState, { name, states }: BlockKind): number | undefined {
  const keyOf = (kind: BlockKind) => `${kind.name} ${Object.entries(kind.states).sort(([a], [b]) => a < b ? -1 : 1).join(' ')}`
  const ids = known.get(world.registry) ?? new Map(Object.keys(world.registry.blockStatesByStateId).map(id => [keyOf(blockKind(world, Number(id))), Number(id)]))
  known.set(world.registry, ids)
  return ids.get(keyOf({ name, states }))
}

/** An empty world of a version, for `Structure.of`. */
export const worldOf = (version: string): WorldState => createState(globalsOf(version)).world

export function builderOf (version: string) {
  const world = worldOf(version), { registry } = world
  for (let x = 0; x < 2; x++) for (let z = 0; z < 2; z++) columnAt(world, x, z)
  const idOf = (name: string, states: Record<string, string | number>) => runtimeIdOf(world, { name, states })
  const has = (name: string): boolean => registry.blocksByName[name] !== undefined
  const put = (at: Vec3, name: string, { face = 1, look = 2, high = false, more = {}, text, color }: How = {}) => {
    const usual = blockKind(world, registry.blocksByName[name]!.defaultState!), click = decided(usual, { face, look, towards: (look ^ 1) as BlockFace, high, yaw: 0 })
    const given = Object.fromEntries(Object.entries({ ...click, ...more }).flatMap(([key, value]) => { const state = [key, `minecraft:${key}`].find(one => one in usual.states); return state && value !== undefined ? [[state, value]] : [] }))
    const states = { ...usual.states, ...given }, id = idOf(name, states)
    if (id === undefined) throw new Error(`${version} has no ${name} ${JSON.stringify(states)}`)
    setBlock(world, at, id)
    const half = otherHalf({ name, states }), other = half && add(at, directionOf(half.towards))
    if (other) setBlock(world, other, idOf(name, { ...states, ['upper_block_bit' in states ? 'upper_block_bit' : 'head_piece_bit']: 1 })!)
    if (text !== undefined) world.blockEntities.set(blockKey(at), root({ id: string('Sign'), Text: string(text), FrontText: compound({ Text: string(text) }) }))
    if (color !== undefined) for (const cell of [at, other!]) world.blockEntities.set(blockKey(cell), root({ id: string('Bed'), color: int(color) }))
  }
  const fill = (from: Vec3, to: Vec3, name: string) => { for (let x = from.x; x <= to.x; x++) for (let y = from.y; y <= to.y; y++) for (let z = from.z; z <= to.z; z++) put({ x, y, z }, name) }
  const take = (size: Vec3) => {
    for (let x = 0; x < size.x; x++) for (let y = 0; y < size.y; y++) for (let z = 0; z < size.z; z++) if (world.columns.get(`${x >> 4} ${z >> 4}`)!.getBlockStateId({ x: x & 15, y, z: z & 15, l: 0 }) === undefined) put({ x, y, z }, 'air')
    return Structure.of(world, { x: 0, y: 0, z: 0 }, { x: size.x - 1, y: size.y - 1, z: size.z - 1 })
  }
  return { world, has, put, fill, take }
}

const at = (x: number, y: number, z: number): Vec3 => ({ x, y, z })

/** Nine blocks wide and deep, and four high. */
export function scene (version: string): Structure {
  const { has, put, fill, take } = builderOf(version), first = (...names: string[]) => names.find(has)!
  const planks = first('oak_planks', 'planks'), slab = first('oak_slab', 'wooden_slab'), slabs = first('oak_double_slab', 'double_wooden_slab')
  fill(at(0, 0, 0), at(8, 0, 8), 'air')
  // a wall with two doors that open to both sides, a slab over them, and a step before them
  fill(at(0, 0, 4), at(8, 1, 4), 'cobblestone')
  put(at(3, 0, 4), 'wooden_door', { look: 2 })
  put(at(4, 0, 4), 'wooden_door', { look: 2, more: { door_hinge_bit: 1 } })
  put(at(0, 0, 4), first('oak_log', 'log'), { face: 1 })
  put(at(0, 1, 4), first('oak_log', 'log'), { face: 1 })
  for (let x = 0; x < 9; x++) put(at(x, 2, 4), x === 3 || x === 4 ? slab : first('oak_log', 'log'), x === 3 || x === 4 ? { face: 1, high: false } : { face: 5 })
  put(at(6, 1, 4), slabs)
  // on the wall, to the south of it
  put(at(1, 1, 5), 'torch', { face: 3 })
  put(at(6, 0, 5), 'ladder', { face: 3 })
  put(at(6, 1, 5), 'ladder', { face: 3 })
  put(at(2, 1, 5), 'stone_button', { face: 3 })
  put(at(8, 1, 5), 'lever', { face: 3, more: { open_bit: 1 } })
  put(at(5, 1, 5), first('wall_sign'), { face: 3, text: 'Built' })
  // under it on the other side
  put(at(1, 2, 3), slab, { face: 2 })
  put(at(2, 2, 3), slab, { face: 2, high: true })
  put(at(1, 1, 3), 'lantern', { face: 0 })
  put(at(7, 2, 3), 'trapdoor', { face: 2, look: 3, high: true, more: { open_bit: 1 } })
  // on the floor
  put(at(0, 0, 0), 'oak_stairs', { look: 5 })
  put(at(1, 0, 0), 'oak_stairs', { look: 4, face: 5, high: true })
  put(at(2, 0, 1), 'bed', { look: 2, color: 14 })
  put(at(4, 0, 0), 'chest', { look: 2 })
  put(at(5, 0, 0), 'furnace', { look: 4 })
  put(at(6, 0, 0), first('observer'), { look: 2 })
  put(at(7, 0, 0), 'piston', { look: 5 })
  put(at(8, 0, 0), 'fence_gate', { look: 5, more: { open_bit: 1 } })
  put(at(0, 0, 7), 'redstone_wire')
  put(at(1, 0, 7), 'unpowered_repeater', { look: 5, more: { repeater_delay: 2 } })
  put(at(2, 0, 7), 'redstone_wire')
  put(at(3, 0, 7), 'unpowered_comparator', { look: 5, more: { output_subtract_bit: 1 } })
  put(at(4, 0, 7), 'redstone_lamp')
  put(at(6, 0, 7), 'rail')
  put(at(6, 0, 8), 'rail')
  put(at(7, 0, 7), 'iron_trapdoor', { look: 2 })
  put(at(8, 0, 7), planks)
  return take(at(9, 4, 9))
}
