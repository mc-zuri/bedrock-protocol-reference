// What the player looks at: the first block or entity on the ray from the eyes.
import { directionOf } from './look.ts'
import type { BlockFace } from '../protocol/enums.ts'
import type { Vec3 } from '../protocol/packets.ts'
import type { ClientState, Entity } from '../state/state.ts'
import { isLiquid } from '../state/use-item.ts'
import { blockKey, blockState, runtimeIdAt, type WorldState } from '../state/world.ts'

/** How far the hand gets with a mouse: to where the ray meets an entity, and to the middle of a block. */
export const REACH = 5.7
/** From 1.20.80 on, and until this version, the middle of the block did not count: measured in recordings. */
const MIDDLE_AGAIN = '1.21.20'
const AXES = ['x', 'y', 'z'] as const
/** The faces that a ray enters which goes up an axis, and down it. */
const ENTERS = { x: [4, 5], y: [0, 1], z: [2, 3] } as const
type Boxes = ReadonlyArray<readonly number[]>
const CUBE: Boxes = [[0, 0, 0, 1, 1, 1]]
/** They have an outline, and the crosshair goes through them. */
const THROUGH = /^(.*_)?air$|water|lava|^structure_void$|^light_block/
/** What lies about or flies is not hit. */
const NO_TARGET = /^(item|xp_orb|.*arrow|thrown_trident|falling_block|fishing_hook|fireworks_rocket|ender_pearl)$/
const BOAT = /(boat|raft)$/, TNT = /^tnt$/
/** The crosshair meets an entity so far before its body, and a wind charge from further off. */
const MARGIN = 0.1, WIND_CHARGE = /wind_charge_projectile$/

/** For so many ticks tnt has just come: one or two, by the frames. */
const NEW = 2n

/** Where the player looks from. */
export const eyesOf = ({ input: { camera: { eyes } }, player: { position: { x, y, z }, sunk } }: ClientState): Vec3 => eyes ?? { x, y: y - sunk, z }

export interface Hit { position: Vec3, face: BlockFace, distance: number }

/** From the eyes to what is looked at; pitch and yaw in degrees. */
export function directionTo ({ pitch, yaw }: { pitch: number, yaw: number }): Vec3 {
  const p = pitch * Math.PI / 180, y = yaw * Math.PI / 180
  return { x: -Math.sin(y) * Math.cos(p), y: -Math.sin(p), z: Math.cos(y) * Math.cos(p) }
}

/** Where a ray enters the first of some boxes; undefined if it misses them or starts in them. */
function enters (from: Vec3, to: Vec3, at: Vec3, boxes: Boxes): Omit<Hit, 'position'> | undefined {
  let first: Omit<Hit, 'position'> | undefined
  for (const box of boxes) {
    let near = -Infinity, far = Infinity, face: BlockFace = 0
    for (const [i, axis] of AXES.entries()) {
      // a ray along the box divides by 0: the infinities say on which side it is
      const a = (at[axis] + box[i]! - from[axis]) / to[axis], b = (at[axis] + box[i + 3]! - from[axis]) / to[axis]
      if (Math.min(a, b) > near) { near = Math.min(a, b); face = ENTERS[axis][to[axis] > 0 ? 0 : 1] }
      far = Math.min(far, Math.max(a, b))
    }
    if (near >= 0 && near <= far && near < (first?.distance ?? Infinity)) first = { face, distance: near }
  }
  return first
}

/** The boxes that the crosshair meets of a block: its outline, not what stops a body. A fence is lower, and grass has one. */
export function outlineOf (world: WorldState, runtimeId: number): Boxes {
  const { registry } = world, name = blockState(world, runtimeId).name.replace('minecraft:', '')
  if (THROUGH.test(name)) return []
  for (const shapes of [registry.blockSelectionShapes, registry.blockCollisionShapes]) {
    const known = shapes?.blocks[name], id = Array.isArray(known) ? known[registry.blocksByName[name]?.states?.indexOf(runtimeId) ?? 0] : known
    const boxes = id === undefined ? undefined : shapes?.shapes[id]
    if (boxes) return boxes
  }
  return CUBE
}

/** Whether a block takes its place, as that of air, water or fire. */
export const isBuiltOver = (world: WorldState, runtimeId: number): boolean => /^((.*_)?air|(flowing_)?(water|lava)|(soul_)?fire)$/.test(blockState(world, runtimeId).name.replace('minecraft:', ''))

/** The first block on a ray, but for those with the keys `skip`; it ends after `reach`, and where the middle of the block is further away than `middle`. */
export function blockOnRay (world: WorldState, from: Vec3, to: Vec3, skip?: Pick<ReadonlySet<string>, 'has'>, reach = REACH, middle = world.registry.version['>=']('1.20.80') && world.registry.version['<'](MIDDLE_AGAIN) ? Infinity : REACH, boxesAt = (id: number, _at: Vec3): Boxes => outlineOf(world, id)): Hit | undefined {
  const at = { x: Math.floor(from.x), y: Math.floor(from.y), z: Math.floor(from.z) }
  const border = (axis: 'x' | 'y' | 'z') => to[axis] ? (at[axis] + (to[axis] > 0 ? 1 : 0) - from[axis]) / to[axis] : Infinity
  for (let distance = 0; distance <= reach;) {
    const id = skip?.has(blockKey(at)) ? undefined : runtimeIdAt(world, at), hit = id === undefined ? undefined : enters(from, to, at, boxesAt(id, at))
    if (hit) return hit.distance <= reach && Math.hypot(...AXES.map(axis => at[axis] + 0.5 - from[axis])) <= middle ? { position: { ...at }, ...hit } : undefined
    const axis = AXES.reduce((a, b) => border(b) < border(a) ? b : a), step = directionOf(ENTERS[axis][to[axis] > 0 ? 1 : 0])
    distance = border(axis)
    for (const one of AXES) at[one] += step[one]
  }
  return undefined
}

/** What is used on water: a bucket, a bottle, a boat and what floats. */
export const USED_ON_WATER = /^(bucket|glass_bottle|water_?lily|lily_pad|frog_spawn|(.*_)?(boat|raft))$/

/** The water or lava that a bucket gets: a source before the first block. Undefined with an entity before it, too. */
export function liquidLookedAt (state: ClientState): Hit | undefined {
  const { input: { camera }, world } = state, from = eyesOf(state), to = directionTo(camera)
  const hit = blockOnRay(world, from, to, undefined, undefined, undefined, (id, at) => isLiquid(state, at) ? CUBE : outlineOf(world, id))
  return hit && isLiquid(state, hit.position) && hit.distance <= (entityOnRay(state, from, to)?.distance ?? Infinity) ? hit : undefined
}

/** Where the crosshair goes into a cell, whatever is in it. */
export function intoCell (state: ClientState, position: Vec3): Hit | undefined {
  const into = enters(eyesOf(state), directionTo(state.input.camera), position, CUBE)
  return into && { position, ...into }
}

/** Whether the crosshair goes through a cell before it meets something, from the eyes or from where they were. */
export function goesThrough (state: ClientState, cell: Vec3, distance = REACH, position = eyesOf(state)): boolean {
  const to = directionTo(state.input.camera), sides = AXES.map(axis => [(cell[axis] - position[axis]) / to[axis], (cell[axis] + 1 - position[axis]) / to[axis]] as const)
  const near = Math.max(0, ...sides.map(([a, b]) => Math.min(a, b))), far = Math.min(distance, ...sides.map(([a, b]) => Math.max(a, b)))
  return near <= far
}

function boxOf ({ type, metadata, box, since }: Entity, tick: bigint): Boxes {
  if (box) return [box.map((side, i) => side + (i < 3 ? -MARGIN : MARGIN))]
  const [width, height] = ['boundingbox_width', 'boundingbox_height'].map(key => Number(metadata.get(key) ?? 0)) as [number, number]
  // the position of these is above their floor, but the client takes it for the floor of tnt that has just come
  const isNew = since !== undefined && tick - since < NEW, floor = BOAT.test(type) ? -0.375 : TNT.test(type) && !isNew ? -0.49 : 0
  const margin = WIND_CHARGE.test(type) ? 1 : MARGIN, side = width / 2 + margin
  return !width || NO_TARGET.test(type) ? [] : [[-side, floor - margin, -side, side, floor + height + margin, side]]
}

/** The first entity on a ray, but for the player, what it rides and what is dying. */
export function entityOnRay ({ entities, player }: ClientState, from: Vec3, to: Vec3, where: (id: bigint, entity: Entity) => Vec3 = (_id, { position }) => position): { entityId: bigint, distance: number } | undefined {
  let first: { entityId: bigint, distance: number } | undefined
  for (const [entityId, entity] of entities) {
    if (entityId === player.entityId || entityId === player.riding?.entityId || entity.dying) continue
    const at = where(entityId, entity), boxes = boxOf(entity, player.tick)
    const inside = boxes.some(box => AXES.every((axis, i) => from[axis] > at[axis] + box[i]! && from[axis] < at[axis] + box[i + 3]!))
    const distance = inside ? 0 : enters(from, to, at, boxes)?.distance ?? Infinity
    if (distance <= REACH && distance < (first?.distance ?? Infinity)) first = { entityId, distance }
  }
  return first
}

/** The entity that the player points at, and where the ray meets it; undefined with a block before it. */
export function pointsAt (state: ClientState, where?: (id: bigint, entity: Entity) => Vec3): { entityId: bigint, at: Vec3 } | undefined {
  const { input: { camera }, world } = state, from = eyesOf(state), to = directionTo(camera), entity = entityOnRay(state, from, to, where)
  if (!entity || entity.distance >= (blockOnRay(world, from, to)?.distance ?? Infinity)) return undefined
  const { entityId, distance } = entity
  return { entityId, at: { x: from.x + to.x * distance, y: from.y + to.y * distance, z: from.z + to.z * distance } }
}

/** The block or the entity that is nearer. */
export function lookedAt (state: ClientState, skip?: Pick<ReadonlySet<string>, 'has'>): { block?: Hit, entityId?: bigint } {
  const { input: { camera }, world } = state, position = eyesOf(state), to = directionTo(camera)
  const block = blockOnRay(world, position, to, skip), entity = entityOnRay(state, position, to)
  if (entity && entity.distance < (block?.distance ?? Infinity)) return { entityId: entity.entityId }
  return block ? { block } : {}
}
