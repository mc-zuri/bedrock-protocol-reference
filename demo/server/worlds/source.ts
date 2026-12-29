// The worlds of the internal server: a grid with every state of every block, or one that was saved.
import type { Registry } from 'prismarine-registry'
import type { Vec } from '../../shared/messages.ts'
import { filesOf, type SentColumn, type SentColumnClass } from './columns.ts'
import type { SavedWorld } from './saved.ts'

export interface Source {
  dimension: number
  /** The runtime id of air. */
  air: number
  /** The feet of the player at the start. */
  start: Vec & { yaw: number }
  /** Undefined where there is nothing: the player can not go there. */
  column: (x: number, z: number) => Promise<SentColumn | undefined>
}

/** Each layer has the first of its names that the version knows. */
const FLOOR = [['bedrock'], ['dirt'], ['dirt'], ['grass_block', 'grass']]
/** The rows in the middle that have no blocks, for the player to walk. */
const PATH = 2

/** The number of the state at a place of the grid; undefined beside it, and on its path. */
export function gridState (states: number, x: number, z: number): number | undefined {
  const width = Math.ceil(Math.sqrt(states)), path = Math.floor(width / 2)
  if (x < 0 || z < 0 || x >= width || (z >= path && z < path + PATH)) return undefined
  const number = (z < path ? z : z - PATH) * width + x
  return number < states ? number : undefined
}

export function grid (registry: Registry, Column: SentColumnClass): Source {
  const { blockStates, blocksByName } = registry as Registry & { blockStates: Array<{ stateId: number }> }, middle = Math.floor(Math.ceil(Math.sqrt(blockStates.length)) / 2)
  const floor = FLOOR.map(names => names.map(name => blocksByName[name]?.defaultState).find(id => id !== undefined)!)
  const made = new Map<string, SentColumn>()
  function make (cx: number, cz: number): SentColumn {
    const column = new Column({ x: cx, z: cz })
    for (let x = 0; x < 16; x++) {
      for (let z = 0; z < 16; z++) {
        for (const [y, id] of floor.entries()) column.setBlockStateId({ x, y, z }, id)
        const state = gridState(blockStates.length, cx * 16 + x, cz * 16 + z)
        if (state !== undefined) column.setBlockStateId({ x, y: floor.length, z }, blockStates[state]!.stateId)
      }
    }
    return column
  }
  return {
    dimension: 0,
    air: blocksByName['air']!.defaultState!,
    start: { x: middle + 0.5, y: floor.length, z: middle + PATH / 2, yaw: -90 },
    column: (x, z) => {
      const key = `${x} ${z}`, column = made.get(key) ?? make(x, z)
      made.set(key, column)
      return Promise.resolve(column)
    }
  }
}

export function saved (world: SavedWorld, registry: Registry, Column: SentColumnClass): Source {
  const { at } = world.info, files = filesOf(registry, Column), read = new Map<string, Promise<SentColumn | undefined>>()
  if (!at) throw new Error('Nobody has played in this world yet')
  return {
    dimension: at.dimension,
    air: registry.blocksByName['air']!.defaultState!,
    start: at,
    column: (x, z) => {
      const key = `${x} ${z}`, column = read.get(key) ?? world.load(at.dimension, x, z).then(json => json === undefined ? undefined : files.read(json))
      read.set(key, column)
      return column
    }
  }
}
