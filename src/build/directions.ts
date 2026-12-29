// The directions that blocks have in their states: each kind of state has its own numbers for them.
import type { BlockFace } from '../protocol/enums.ts'

/** To the north, south, west or east. */
export type Side = 2 | 3 | 4 | 5
export const SIDES: readonly Side[] = [2, 3, 4, 5]
export const isSide = (face: BlockFace): face is Side => face > 1

const WORDS = ['down', 'up', 'north', 'south', 'west', 'east'] as const
/** Seen from above, with the clock. */
const ROUND: readonly Side[] = [2, 5, 3, 4]
/** The place of a side in what the states count from 0: `direction`, that of stairs, and that of doors. */
const QUARTERS: readonly Side[] = [3, 4, 2, 5], STAIRS: readonly Side[] = [5, 4, 3, 2]

export const opposite = (face: BlockFace): BlockFace => (face ^ 1) as BlockFace
export const turned = (side: Side, quarters: number): Side => ROUND[(ROUND.indexOf(side) + quarters + 4) % 4]!

export type Value = string | number
export const word = (face: BlockFace): string => WORDS[face]
export const quarter = (side: Side): number => QUARTERS.indexOf(side)
export const stair = (side: Side): number => STAIRS.indexOf(side)
export const sideOfQuarter = (value: Value): Side => QUARTERS[Number(value) & 3]!
export const sideOfStair = (value: Value): Side => STAIRS[Number(value) & 3]!
/** A face that a state has as a word or as its number. */
export const faceOf = (value: Value): BlockFace => (typeof value === 'number' ? value : WORDS.indexOf(value as 'up')) as BlockFace
/** The same way as the other value has it. */
export const like = (value: Value, face: BlockFace): Value => typeof value === 'number' ? face : word(face)
