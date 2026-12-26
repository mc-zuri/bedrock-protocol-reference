// The player itself.
import type { GameMode, Vec3 } from '../protocol/packets.ts'

export interface PlayerState {
  entityId: bigint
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
}

export const createPlayer = (known: Partial<PlayerState> = {}): PlayerState => ({
  entityId: 0n,
  gameMode: 'survival',
  position: { x: 0, y: 0, z: 0 },
  rotation: { pitch: 0, yaw: 0 },
  teleported: false,
  tick: 0n,
  selected: 0,
  ...known
})
