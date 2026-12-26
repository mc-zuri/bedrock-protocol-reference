// The player itself.
import type { GameMode, Vec3 } from '../protocol/packets.ts'

/** A block that the player breaks. */
export interface Digging {
  position: Vec3
  face: number
  /** What the next input says: 'at once' is the start and the end in one. */
  stage: 'start' | 'go on' | 'end' | 'at once' | 'let go'
}

export interface PlayerState {
  entityId: bigint
  /** The id that lasts, by which some packets name the player. */
  uniqueId: bigint
  gameMode: GameMode
  /** Of the eyes. */
  position: Vec3
  rotation: { pitch: number, yaw: number }
  /** The server has moved the player, and the next input says that the client has followed. */
  teleported: boolean
  /** The number of the next input. */
  tick: bigint
  /** The hotbar slot that is in the hand. */
  selected: number
  digging?: Digging | undefined
}

export const createPlayer = (known: Partial<PlayerState> = {}): PlayerState => ({
  entityId: 0n,
  uniqueId: 0n,
  gameMode: 'survival',
  position: { x: 0, y: 0, z: 0 },
  rotation: { pitch: 0, yaw: 0 },
  teleported: false,
  tick: 0n,
  selected: 0,
  ...known
})
