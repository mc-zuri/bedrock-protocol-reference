// The player itself.
import type { Digging } from '../protocol/codecs/digging.ts'
import type { HotbarSlot } from '../protocol/enums.ts'
import type { GameMode, Vec3 } from '../protocol/packets.ts'

export type { DigStage, Digging } from '../protocol/codecs/digging.ts'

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
  selected: HotbarSlot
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
