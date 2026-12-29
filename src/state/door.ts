// Doors, trapdoors and the gates of fences: what they fill of their cell, as they are and after a click.
import type { Vec3 } from '../protocol/packets.ts'
import { blockKind, runtimeIdAt, type BlockKind, type WorldState } from './world.ts'

/** From the lowest corner to the highest, in the cell. */
export type Leaf = readonly [number, number, number, number, number, number]
export interface Door {
  /** Its lower half, which opens and shuts both. */
  position: Vec3
  /** Those of iron need redstone. */
  byHand: boolean
  /** Undefined where nothing is in the way. */
  leaf: Leaf | undefined
  /** After a click. */
  turned: Leaf | undefined
}

export const DOOR = /(^|_)(trap)?door$|fence_gate$/
const TWO_HIGH = /(^|_)door$/
const THIN = Math.fround(0.1825), FAR = Math.fround(0.8175)
const WEST: Leaf = [0, 0, 0, THIN, 1, 1], EAST: Leaf = [FAR, 0, 0, 1, 1, 1], NORTH: Leaf = [0, 0, 0, 1, 1, THIN], SOUTH: Leaf = [0, 0, FAR, 1, 1, 1]
const LOW: Leaf = [0, 0, 0, 1, THIN, 1], HIGH: Leaf = [0, FAR, 0, 1, 1, 1]
/** Nobody gets past a shut one, nor over it. */
const GATE: Leaf = [0, 0, 0, 1, 1.5, 1]
const FACINGS = ['south', 'west', 'north', 'east']
/** By the facing. */
const SHUT = [WEST, NORTH, EAST, SOUTH] as const, LEFT = [NORTH, EAST, SOUTH, WEST] as const, RIGHT = [SOUTH, WEST, NORTH, EAST] as const, FLAPS = [WEST, EAST, NORTH, SOUTH] as const

const facingOf = ({ states }: BlockKind): number => {
  const facing = FACINGS.indexOf(String(states['minecraft:cardinal_direction']))
  return facing < 0 ? Number(states['direction']) & 3 : facing
}

export function doorAt (world: WorldState, at: Vec3): Door | undefined {
  const kindAt = (position: Vec3) => { const id = runtimeIdAt(world, position); return id === undefined ? undefined : blockKind(world, id) }
  const block = kindAt(at)
  if (!block || !DOOR.test(block.name)) return undefined
  const byHand = !block.name.startsWith('iron_'), door = (position: Vec3, isOpen: boolean, open: Leaf | undefined, shut: Leaf): Door => ({ position, byHand, leaf: isOpen ? open : shut, turned: isOpen ? shut : open })
  if (!TWO_HIGH.test(block.name)) {
    const { states } = block, isOpen = Number(states['open_bit']) === 1
    return block.name.endsWith('gate') ? door(at, isOpen, undefined, GATE) : door(at, isOpen, FLAPS[facingOf(block) as 0], Number(states['upside_down_bit']) ? HIGH : LOW)
  }
  // the lower half has the facing, and the upper one the hinge
  const isUpper = Number(block.states['upper_block_bit']) === 1, position = isUpper ? { ...at, y: at.y - 1 } : at
  const lower = isUpper ? kindAt(position) : block, upper = isUpper ? block : kindAt({ ...at, y: at.y + 1 })
  if (lower?.name !== block.name || upper?.name !== block.name) return { position: at, byHand: false, leaf: WEST, turned: WEST }
  const facing = facingOf(lower) as 0
  return door(position, Number(lower.states['open_bit']) === 1, (Number(upper.states['door_hinge_bit']) ? RIGHT : LEFT)[facing], SHUT[facing])
}
