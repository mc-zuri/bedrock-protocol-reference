// Where `goto` goes to, as mineflayer-pathfinder asks for it.
import pathfinding, { type Cell, type Goal } from 'mineflayer-pathfinder'
import type { Bot } from './bot.ts'
import type { Client } from './client.ts'
import { Dangers } from './dangers.ts'
import type { Vec3 } from '../protocol/packets.ts'
import { blockKey } from '../state/world.ts'

/** Who follows plans again when the other one has gone so far, in blocks. */
const MOVED = 2

/** Who has stopped swimming sinks, and a flight may end half a block lower. */
export function isIn ({ player: { position: { x, y, z } }, state: { player: { inWater, abilities: { flying } } } }: Client, goal: Goal): boolean {
  return (inWater ? [0.01, 1.01, 2.01] : flying ? [0, 0.5] : [0.01]).some(up => goal.isEnd({ x: Math.floor(x), y: Math.floor(y + up), z: Math.floor(z) }))
}

/** The top of what is in a cell is somewhere in it, as with a slab: who stands on that is in its cell, but the search has it in the one above. */
const isLow = (bot: Pick<Bot, 'blockAt'>, cell: Cell): boolean => { const top = Math.max(0, ...bot.blockAt(cell)!.shapes!.map(shape => shape[4]!)); return top > 0 && top < 1 }

/** One of some cells, whichever is the shortest way. */
export function goalAmong (bot: Pick<Bot, 'blockAt'>, cells: readonly Vec3[]): Goal & Vec3 {
  const keys = new Set(cells.map(blockKey))
  return {
    ...cells[0]!,
    heuristic: ({ x, y, z }) => { let least = Infinity; for (const cell of cells) least = Math.min(least, Math.hypot(cell.x - x, cell.y - y, cell.z - z)); return least },
    isEnd: ({ x, y, z }) => { const below = { x, y: y - 1, z }; return keys.has(blockKey({ x, y, z })) || (keys.has(blockKey(below)) && isLow(bot, below)) },
    isValid: () => true,
    hasChanged: () => false
  }
}

/** Within `range` of a cell; with `now` it moves. */
export function goalAt (client: Client, bot: Pick<Bot, 'blockAt'>, to: Vec3, range: number, now?: () => Vec3 | undefined): Goal & Vec3 {
  let near = new pathfinding.goals.GoalNear(to.x, to.y, to.z, range)
  // in a boat nobody is there yet
  const isEnd = (cell: Cell & { boat?: boolean }) => { if (cell.boat) return false; const below = { x: cell.x, y: cell.y - 1, z: cell.z }; return near.isEnd(cell) || (near.isEnd(below) && isLow(bot, below)) }
  // a glide aims there
  const goal: Goal & Vec3 = { ...to, heuristic: cell => near.heuristic(cell), isEnd, isValid: () => true, hasChanged: () => {
    const at = now?.(), moved = at ? Math.hypot(at.x - goal.x, at.y - goal.y, at.z - goal.z) : 0
    // a step aside counts only for who has got there
    if (!at || !moved || (moved < MOVED && !isIn(client, goal))) return false
    Object.assign(goal, at)
    near = new pathfinding.goals.GoalNear(at.x, at.y, at.z, range)
    return true
  } }
  return goal
}

/** Anywhere out of the reach of the blasts. */
export function awayFrom (blasts: readonly Vec3[]): Goal {
  return { heuristic: cell => Math.max(0, Dangers.within(blasts, cell)), isEnd: cell => Dangers.within(blasts, cell) <= 0, isValid: () => true, hasChanged: () => false }
}
